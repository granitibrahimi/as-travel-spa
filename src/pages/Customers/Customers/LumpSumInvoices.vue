<script setup>
import { onMounted, ref } from 'vue';
import api from '../../../helpers/api.js';
import { money } from '../../../helpers/money.js';
import { castPaginated } from '../../../types/responses.js';
import { downloadLumpSumInvoice } from '../../../helpers/lumpSumInvoices.js';
import { useAuthStore } from '../../../stores/auth.js';
import { useNotificationsStore } from '../../../stores/notifications';
import FullWidthBox from '../../../components/FullWidthBox.vue';
import DropdownMenu from '../../../components/DropdownMenu.vue';
import ConfirmDialog from '../../../components/ConfirmDialog.vue';
import ApiPagination from '../../../components/ApiPagination.vue';
import Loader from '../../../components/Loader.vue';

// The customer's lump sum invoices on the customer page: download each with
// or without the annex, or delete one. New ones start from the page header.
const props = defineProps({
    customer: { type: Object, required: true },
});

const auth = useAuthStore();
const notifications = useNotificationsStore();

const lumpSums = ref(null);
const page = ref(1);
const toDelete = ref(null);
const deleting = ref(false);

async function load() {
    const { data } = await api.get(`/customers/customers/${props.customer.id}/lump-sum-invoices`, { params: { page: page.value } });
    lumpSums.value = castPaginated(data);
}

onMounted(load);

function goToPage(next) {
    page.value = next;
    load();
}

async function download(lumpSum, withAnnex) {
    try {
        await downloadLumpSumInvoice(lumpSum, withAnnex);
    } catch {
        notifications.push({ type: 'error', message: 'Could not download the PDF.' });
    }
}

async function confirmDelete() {
    if (deleting.value) {
        return;
    }

    deleting.value = true;

    try {
        await api.delete(`/customers/lump-sum-invoices/${toDelete.value.id}`);
        toDelete.value = null;
        await load();
    } finally {
        deleting.value = false;
    }
}

const actions = (lumpSum) => [
    { label: 'Download with annex', action: () => download(lumpSum, true) },
    { label: 'Download without annex', action: () => download(lumpSum, false) },
    ...(auth.can('customerLumpSumInvoices.delete') ? [{ label: 'Delete', danger: true, action: () => (toDelete.value = lumpSum) }] : []),
];
</script>

<template>
    <FullWidthBox title="Lump Sum Invoices" :collapsible="false">
        <div class="overflow-x-auto">
            <table class="w-full border-collapse border border-gray-300 text-sm">
                <thead>
                    <tr class="text-left text-xs uppercase text-gray-500">
                        <th class="border border-gray-300 px-2 py-2" style="width: 130px;">Number</th>
                        <th class="border border-gray-300 px-2 py-2" style="width: 100px;">Date</th>
                        <th class="border border-gray-300 px-2 py-2">Invoices</th>
                        <th class="border border-gray-300 px-2 py-2 text-right" style="width: 120px;">Total</th>
                        <th class="border border-gray-300 px-2 py-2 text-right" style="width: 120px;">Paid</th>
                        <th class="border border-gray-300 px-2 py-2 text-right" style="width: 120px;">Left to pay</th>
                        <th class="border border-gray-300 px-2 py-2" style="width: 150px;">Created by</th>
                        <th class="border border-gray-300 px-2 py-2 whitespace-nowrap" style="width: 140px;">Created at</th>
                        <th class="border border-gray-300 px-2 py-2 text-center" style="width: 80px;">Actions</th>
                    </tr>
                </thead>
                <tbody>
                    <tr v-if="! lumpSums">
                        <td colspan="9" class="border border-gray-300 px-2 py-2"><Loader /></td>
                    </tr>
                    <tr v-else-if="lumpSums.data.length === 0">
                        <td colspan="9" class="border border-gray-300 px-2 py-4 text-center text-gray-400">No lump sum invoices yet.</td>
                    </tr>
                    <tr v-for="lumpSum in lumpSums?.data ?? []" :key="lumpSum.id" class="hover:bg-gray-50">
                        <td class="border border-gray-300 px-2 py-2 font-medium">
                            <button type="button" class="text-red-700 hover:underline" title="Download with annex" @click="download(lumpSum, true)">{{ lumpSum.gen_id }}</button>
                        </td>
                        <td class="border border-gray-300 px-2 py-2 whitespace-nowrap">{{ lumpSum.on_date }}</td>
                        <td class="border border-gray-300 px-2 py-2" :title="lumpSum.invoices.join(', ')">
                            <span class="font-medium">{{ lumpSum.invoices_count }}:</span>{{ " " }}
                            <template v-for="(number, index) in lumpSum.invoices.slice(0, 6)" :key="number">
                                <span class="whitespace-nowrap">{{ number }}</span><span v-if="index < Math.min(lumpSum.invoices.length, 6) - 1">, </span>
                            </template>
                            <span v-if="lumpSum.invoices.length > 6" class="text-gray-500"> and {{ lumpSum.invoices.length - 6 }} more</span>
                        </td>
                        <td class="border border-gray-300 px-2 py-2 text-right tabular-nums">{{ money(lumpSum.amount) }}</td>
                        <td class="border border-gray-300 px-2 py-2 text-right tabular-nums">{{ money(lumpSum.paid_amount) }}</td>
                        <td class="border border-gray-300 px-2 py-2 text-right font-semibold tabular-nums">{{ money(lumpSum.open_amount) }}</td>
                        <td class="border border-gray-300 px-2 py-2">{{ lumpSum.created_by?.name ?? '—' }}</td>
                        <td class="border border-gray-300 px-2 py-2 whitespace-nowrap">{{ lumpSum.created_at }}</td>
                        <td class="border border-gray-300 px-2 py-2 text-center">
                            <DropdownMenu :items="actions(lumpSum)" />
                        </td>
                    </tr>
                </tbody>
            </table>
        </div>

        <ApiPagination v-if="lumpSums && lumpSums.pagination?.last_page > 1" :paginator="lumpSums.pagination" class="mt-4" @page="goToPage" />

        <ConfirmDialog
            :show="Boolean(toDelete)"
            title="Delete this lump sum invoice?"
            :message="toDelete ? `${toDelete.gen_id} will be deleted. The ${toDelete.invoices_count} invoice(s) behind it are not changed.` : ''"
            confirm-label="Yes, delete"
            confirm-variant="danger"
            :processing="deleting"
            @confirm="confirmDelete"
            @cancel="toDelete = null"
        />
    </FullWidthBox>
</template>
