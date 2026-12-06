<script setup>
import { computed, ref, watch } from 'vue';
import { money } from '../../../helpers/money';
import api from '../../../helpers/api';
import { routeUrl } from '../../../helpers/route.js';
import { castPaginated, castResource } from '../../../types/responses.js';
import { downloadFile } from '../../../helpers/download.js';
import { useNotificationsStore } from '../../../stores/notifications';
import { useAuthStore } from '../../../stores/auth';
import AppLayout from '../../../layouts/AppLayout.vue';
import FullWidthBox from '../../../components/FullWidthBox.vue';
import Button from '../../../components/Button.vue';
import InputText from '../../../components/Form/InputText.vue';
import DateInput from '../../../components/Form/DateInput.vue';
import AsyncSelect from '../../../components/Form/AsyncSelect.vue';
import DropdownMenu from '../../../components/DropdownMenu.vue';
import ConfirmDialog from '../../../components/ConfirmDialog.vue';
import ApiPagination from '../../../components/ApiPagination.vue';
import Loader from '../../../components/Loader.vue';

// AQP institutions invoiced one invoice at a time: pick a customer, select the
// invoices not printed yet, "Save and print". The selection is saved as a
// print (cut-off) so those invoices aren't offered again, and the PDF has
// each invoice on its own page in the AQP layout.
const auth = useAuthStore();
const notifications = useNotificationsStore();

const customerId = ref(null);
const customerName = ref('');
const filters = ref({ from: '', to: '', q: '' });

const invoices = ref(null);
const loadingInvoices = ref(false);
const selected = ref(new Set());
const saving = ref(false);

const batches = ref(null);
const batchPage = ref(1);
const toDelete = ref(null);
const deleting = ref(false);

const canCreate = computed(() => auth.can('aqpPrints.create'));

async function loadInvoices() {
    if (! customerId.value || ! canCreate.value) {
        invoices.value = null;
        return;
    }

    loadingInvoices.value = true;

    try {
        const { data } = await api.get('/customers/aqp-prints/invoices', {
            params: { customer_id: customerId.value, ...filters.value },
        });
        invoices.value = castResource(data);
        selected.value = new Set();
    } finally {
        loadingInvoices.value = false;
    }
}

async function loadBatches() {
    if (! customerId.value) {
        batches.value = null;
        return;
    }

    const { data } = await api.get('/customers/aqp-prints', { params: { customer_id: customerId.value, page: batchPage.value } });
    batches.value = castPaginated(data);
}

watch(customerId, () => {
    filters.value = { from: '', to: '', q: '' };
    batchPage.value = 1;
    loadInvoices();
    loadBatches();
});

function clearFilters() {
    filters.value = { from: '', to: '', q: '' };
    loadInvoices();
}

function toggle(id) {
    const next = new Set(selected.value);
    next.has(id) ? next.delete(id) : next.add(id);
    selected.value = next;
}

const allSelected = computed(() => (invoices.value?.length ?? 0) > 0 && selected.value.size === invoices.value.length);

function toggleAll() {
    selected.value = allSelected.value ? new Set() : new Set(invoices.value.map((invoice) => invoice.id));
}

const selectedTotal = computed(() => (invoices.value ?? [])
    .filter((invoice) => selected.value.has(invoice.id))
    .reduce((sum, invoice) => sum + invoice.amount, 0));

async function downloadBatch(batch) {
    try {
        await downloadFile(`/customers/aqp-prints/${batch.id}/pdf`, {
            fallbackName: batch.invoices_count === 1 ? `Fatura-${batch.invoices?.[0] ?? batch.id}.pdf` : `Faturat-${batch.id}.pdf`,
        });
    } catch {
        notifications.push({ type: 'error', message: 'Could not download the PDF.' });
    }
}

async function saveAndPrint() {
    if (saving.value || selected.value.size === 0) {
        return;
    }

    saving.value = true;

    try {
        const ids = [...selected.value];
        const { data } = await api.post('/customers/aqp-prints', { customer_id: customerId.value, invoice_ids: ids });
        await downloadBatch({ id: data.data.id, invoices_count: ids.length });
        notifications.push({ type: 'success', message: `${ids.length} invoice(s) saved as printed.` });
        batchPage.value = 1;
        await Promise.all([loadInvoices(), loadBatches()]);
    } catch (error) {
        notifications.push({ type: 'error', message: error.response?.data?.errors?.invoice_ids?.[0] ?? 'Could not save the print.' });
    } finally {
        saving.value = false;
    }
}

async function confirmDelete() {
    if (deleting.value) {
        return;
    }

    deleting.value = true;

    try {
        await api.delete(`/customers/aqp-prints/${toDelete.value.id}`);
        toDelete.value = null;
        await Promise.all([loadInvoices(), loadBatches()]);
    } finally {
        deleting.value = false;
    }
}

const batchActions = (batch) => [
    { label: batch.invoices_count === 1 ? 'Shkarko Faturen' : 'Shkarko Faturat', action: () => downloadBatch(batch) },
    ...(auth.can('aqpPrints.delete') ? [{ label: 'Delete (print again later)', danger: true, action: () => (toDelete.value = batch) }] : []),
];

function goToBatchPage(page) {
    batchPage.value = page;
    loadBatches();
}
</script>

<template>
    <AppLayout title="AQP Invoice Prints" fluid>
        <FullWidthBox title="AQP Invoice Prints" :collapsible="false">
            <p class="mb-4 text-sm text-gray-600">
                For institutions that get each invoice on its own. Pick a customer, select the invoices that weren't printed yet and click
                <strong>Save and print</strong>. They are saved as printed, so next time only the new ones show up.
            </p>

            <div class="grid grid-cols-1 gap-3 md:grid-cols-3">
                <AsyncSelect
                    :key="customerId ?? 'none'"
                    v-model="customerId"
                    label="Customer *"
                    url="customers/aqp-invoices/customers"
                    placeholder="Select a customer"
                    :initial-option="customerId ? { name: customerName } : null"
                    @change="(option) => (customerName = option?.label ?? '')"
                />
            </div>

            <template v-if="customerId && canCreate">
                <form class="mt-4 grid grid-cols-1 gap-3 md:grid-cols-5" @submit.prevent="loadInvoices">
                    <DateInput v-model="filters.from" label="Invoice date from" />
                    <DateInput v-model="filters.to" label="Invoice date to" />
                    <InputText v-model="filters.q" label="Search" placeholder="Invoice nr, traveller…" />
                    <div class="flex items-end gap-2 md:col-span-2">
                        <Button type="submit" variant="primary" :loading="loadingInvoices">Filter</Button>
                        <Button type="button" @click="clearFilters">Clear</Button>
                    </div>
                </form>

                <div class="mt-4 flex flex-wrap items-center justify-between gap-2">
                    <div class="text-sm text-gray-600">
                        <template v-if="invoices">
                            {{ invoices.length }} not printed · {{ selected.size }} selected · {{ money(selectedTotal) }}
                        </template>
                    </div>
                    <Button variant="primary" :loading="saving" :disabled="selected.size === 0" @click="saveAndPrint">
                        Save and print ({{ selected.size }})
                    </Button>
                </div>

                <div class="mt-2 overflow-x-auto">
                    <table class="w-full border-collapse border border-gray-300 text-sm">
                        <thead>
                            <tr class="text-left text-xs uppercase text-gray-500">
                                <th class="border border-gray-300 px-2 py-2 text-center" style="width: 40px;">
                                    <input type="checkbox" :checked="allSelected" :disabled="! invoices?.length" @change="toggleAll">
                                </th>
                                <th class="border border-gray-300 px-2 py-2" style="width: 150px;">Invoice</th>
                                <th class="border border-gray-300 px-2 py-2 whitespace-nowrap" style="width: 110px;">Date</th>
                                <th class="border border-gray-300 px-2 py-2">Travellers</th>
                                <th class="border border-gray-300 px-2 py-2">Destination</th>
                                <th class="border border-gray-300 px-2 py-2 text-right" style="width: 120px;">Amount</th>
                                <th class="border border-gray-300 px-2 py-2 text-right" style="width: 120px;">Open</th>
                            </tr>
                        </thead>
                        <tbody>
                            <tr v-if="loadingInvoices || ! invoices">
                                <td colspan="7" class="border border-gray-300 px-2 py-2"><Loader /></td>
                            </tr>
                            <tr v-else-if="invoices.length === 0">
                                <td colspan="7" class="border border-gray-300 px-2 py-4 text-center text-gray-400">Every invoice of this customer is already printed.</td>
                            </tr>
                            <tr
                                v-for="invoice in (loadingInvoices ? [] : invoices ?? [])"
                                :key="invoice.id"
                                class="cursor-pointer hover:bg-gray-50"
                                :class="{ 'bg-red-50': selected.has(invoice.id) }"
                                @click="toggle(invoice.id)"
                            >
                                <td class="border border-gray-300 px-2 py-2 text-center">
                                    <input type="checkbox" :checked="selected.has(invoice.id)" @click.stop="toggle(invoice.id)">
                                </td>
                                <td class="border border-gray-300 px-2 py-2 font-medium">
                                    <a :href="routeUrl('customerInvoices.show', invoice.id)" target="_blank" class="text-red-600 hover:underline" @click.stop>{{ invoice.gen_id }}</a>
                                </td>
                                <td class="border border-gray-300 px-2 py-2 whitespace-nowrap">{{ invoice.on_date }}</td>
                                <td class="border border-gray-300 px-2 py-2">{{ invoice.persons.join(', ') || '—' }}</td>
                                <td class="border border-gray-300 px-2 py-2">{{ invoice.destinations.join(', ') || '—' }}</td>
                                <td class="border border-gray-300 px-2 py-2 text-right tabular-nums">{{ money(invoice.amount) }}</td>
                                <td class="border border-gray-300 px-2 py-2 text-right tabular-nums">{{ money(invoice.open_amount) }}</td>
                            </tr>
                        </tbody>
                    </table>
                </div>
            </template>
        </FullWidthBox>

        <FullWidthBox v-if="customerId" title="Saved prints" class="mt-4" :collapsible="false">
            <div class="overflow-x-auto">
                <table class="w-full border-collapse border border-gray-300 text-sm">
                    <thead>
                        <tr class="text-left text-xs uppercase text-gray-500">
                            <th class="border border-gray-300 px-2 py-2 whitespace-nowrap" style="width: 140px;">Printed at</th>
                            <th class="border border-gray-300 px-2 py-2">Invoices</th>
                            <th class="border border-gray-300 px-2 py-2 text-right" style="width: 120px;">Amount</th>
                            <th class="border border-gray-300 px-2 py-2">Printed by</th>
                            <th class="border border-gray-300 px-2 py-2 text-center" style="width: 80px;">Actions</th>
                        </tr>
                    </thead>
                    <tbody>
                        <tr v-if="! batches">
                            <td colspan="5" class="border border-gray-300 px-2 py-2"><Loader /></td>
                        </tr>
                        <tr v-else-if="batches.data.length === 0">
                            <td colspan="5" class="border border-gray-300 px-2 py-4 text-center text-gray-400">Nothing printed yet for this customer.</td>
                        </tr>
                        <tr v-for="batch in batches?.data ?? []" :key="batch.id" class="hover:bg-gray-50">
                            <td class="border border-gray-300 px-2 py-2 whitespace-nowrap">{{ batch.created_at }}</td>
                            <td class="border border-gray-300 px-2 py-2">
                                <span class="font-medium">{{ batch.invoices_count }}</span>:
                                {{ batch.invoices.slice(0, 6).join(', ') }}<span v-if="batch.invoices.length > 6"> and {{ batch.invoices.length - 6 }} more</span>
                            </td>
                            <td class="border border-gray-300 px-2 py-2 text-right tabular-nums">{{ money(batch.amount) }}</td>
                            <td class="border border-gray-300 px-2 py-2">{{ batch.created_by?.name ?? '—' }}</td>
                            <td class="border border-gray-300 px-2 py-2 text-center">
                                <DropdownMenu :items="batchActions(batch)" />
                            </td>
                        </tr>
                    </tbody>
                </table>
            </div>

            <ApiPagination v-if="batches" :paginator="batches.pagination" class="mt-4" @page="goToBatchPage" />
        </FullWidthBox>

        <ConfirmDialog
            :show="Boolean(toDelete)"
            title="Delete this print?"
            :message="toDelete ? `The ${toDelete.invoices_count} invoice(s) in this print will show up as not printed again.` : ''"
            confirm-label="Yes, delete"
            confirm-variant="danger"
            :processing="deleting"
            @confirm="confirmDelete"
            @cancel="toDelete = null"
        />
    </AppLayout>
</template>
