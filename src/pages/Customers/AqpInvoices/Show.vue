<script setup>
import { onMounted, ref } from 'vue';
import { RouterLink, useRoute, useRouter } from 'vue-router';
import { money } from '../../../helpers/money';
import api from '../../../helpers/api';
import { routeUrl } from '../../../helpers/route.js';
import { castResource } from '../../../types/responses.js';
import { downloadFile } from '../../../helpers/download.js';
import { useNotificationsStore } from '../../../stores/notifications';
import DropdownMenu from '../../../components/DropdownMenu.vue';
import { useAuthStore } from '../../../stores/auth';
import AppLayout from '../../../layouts/AppLayout.vue';
import FullWidthBox from '../../../components/FullWidthBox.vue';
import Button from '../../../components/Button.vue';
import ConfirmDialog from '../../../components/ConfirmDialog.vue';
import Loader from '../../../components/Loader.vue';

const route = useRoute();
const router = useRouter();
const auth = useAuthStore();
const notifications = useNotificationsStore();

async function downloadPdf(version) {
    try {
        await downloadFile(`/customers/aqp-invoices/${aqpInvoice.value.id}/pdf`, {
            fallbackName: `AqpInvoice-${aqpInvoice.value.gen_id}-${version.key}.pdf`,
            config: { params: { version: version.key } },
        });
    } catch {
        notifications.push({ type: 'error', message: 'Could not download the PDF.' });
    }
}

const pdfItems = () => (aqpInvoice.value?.pdf_versions ?? []).map((version) => ({ label: `PDF: ${version.label}`, action: () => downloadPdf(version) }));

const aqpInvoice = ref(null);
const confirmingDelete = ref(false);
const deleting = ref(false);

onMounted(async () => {
    const { data } = await api.get(`/customers/aqp-invoices/${route.params.id}`);
    aqpInvoice.value = castResource(data);
});

async function confirmDelete() {
    if (deleting.value) {
        return;
    }

    deleting.value = true;

    try {
        await api.delete(`/customers/aqp-invoices/${aqpInvoice.value.id}`);
        router.push(routeUrl('aqpInvoices.list'));
    } finally {
        deleting.value = false;
    }
}
</script>

<template>
    <AppLayout :title="aqpInvoice ? `AQP invoice ${aqpInvoice.gen_id}` : 'AQP invoice'" fluid>
        <Loader v-if="! aqpInvoice" />

        <div v-else class="space-y-6">
            <FullWidthBox :title="`AQP invoice ${aqpInvoice.gen_id}`" :collapsible="false">
                <template #actions>
                    <DropdownMenu v-if="pdfItems().length" :items="pdfItems()" class="mr-2" />
                    <Button
                        v-if="auth.can('aqpInvoices.edit')"
                        size="sm"
                        :href="routeUrl('aqpInvoices.edit', aqpInvoice.id)"
                        @click.prevent="router.push(routeUrl('aqpInvoices.edit', aqpInvoice.id))"
                    >Edit</Button>
                    <Button v-if="auth.can('aqpInvoices.delete')" size="sm" variant="danger" class="ml-2" @click="confirmingDelete = true">Delete</Button>
                </template>

                <dl class="grid grid-cols-1 gap-x-6 gap-y-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
                    <div>
                        <dt class="text-xs uppercase text-gray-500">Customer</dt>
                        <dd class="font-medium">
                            <RouterLink v-if="aqpInvoice.customer" :to="routeUrl('customers.show', aqpInvoice.customer.id)" class="text-red-600 hover:underline">{{ aqpInvoice.customer.name }}</RouterLink>
                            <span v-if="aqpInvoice.customer?.type" class="ml-1 text-xs text-gray-500">({{ aqpInvoice.customer.type }})</span>
                        </dd>
                    </div>
                    <div>
                        <dt class="text-xs uppercase text-gray-500">Date</dt>
                        <dd class="font-medium">{{ aqpInvoice.on_date }}</dd>
                    </div>
                    <div>
                        <dt class="text-xs uppercase text-gray-500">Created by</dt>
                        <dd>{{ aqpInvoice.created_by?.name ?? '—' }}</dd>
                    </div>
                    <div>
                        <dt class="text-xs uppercase text-gray-500">Created at</dt>
                        <dd>{{ aqpInvoice.created_at }}</dd>
                    </div>
                    <div>
                        <dt class="text-xs uppercase text-gray-500">Persons</dt>
                        <dd class="font-medium tabular-nums">{{ aqpInvoice.totals.persons }}</dd>
                    </div>
                    <div>
                        <dt class="text-xs uppercase text-gray-500">Sold total</dt>
                        <dd class="font-medium tabular-nums">{{ money(aqpInvoice.totals.sold_value) }}</dd>
                    </div>
                    <div>
                        <dt class="text-xs uppercase text-gray-500">Buying total</dt>
                        <dd class="tabular-nums">{{ money(aqpInvoice.totals.buying_value) }}</dd>
                    </div>
                    <div>
                        <dt class="text-xs uppercase text-gray-500">SVC</dt>
                        <dd class="tabular-nums">{{ money(aqpInvoice.totals.svc) }}</dd>
                    </div>
                    <div v-if="aqpInvoice.note" class="sm:col-span-2 lg:col-span-4">
                        <dt class="text-xs uppercase text-gray-500">Note</dt>
                        <dd class="whitespace-pre-line">{{ aqpInvoice.note }}</dd>
                    </div>
                </dl>
            </FullWidthBox>

            <FullWidthBox title="Persons" :collapsible="false">
                <div class="overflow-x-auto">
                    <table class="w-full border-collapse border border-gray-300 text-sm">
                        <thead>
                            <tr class="text-left text-xs uppercase text-gray-500">
                                <th class="border border-gray-300 px-2 py-2" style="width: 40px;">#</th>
                                <th class="border border-gray-300 px-2 py-2">Invoice</th>
                                <th class="border border-gray-300 px-2 py-2 whitespace-nowrap">Inv. date</th>
                                <th class="border border-gray-300 px-2 py-2">Department</th>
                                <th class="border border-gray-300 px-2 py-2">Traveller</th>
                                <th class="border border-gray-300 px-2 py-2">Ticket</th>
                                <th class="border border-gray-300 px-2 py-2">Product / Supplier</th>
                                <th class="border border-gray-300 px-2 py-2">Destination</th>
                                <th class="border border-gray-300 px-2 py-2 whitespace-nowrap">Travel dates</th>
                                <th class="border border-gray-300 px-2 py-2 text-right">Sold</th>
                                <th class="border border-gray-300 px-2 py-2 text-right">Buying</th>
                                <th class="border border-gray-300 px-2 py-2 text-right">SVC</th>
                            </tr>
                        </thead>
                        <tbody>
                            <tr v-if="aqpInvoice.persons.length === 0">
                                <td colspan="12" class="border border-gray-300 px-2 py-4 text-center text-gray-400">No persons on this AQP invoice.</td>
                            </tr>
                            <tr v-for="(person, index) in aqpInvoice.persons" :key="person.id" class="hover:bg-gray-50">
                                <td class="border border-gray-300 px-2 py-2 text-gray-500 tabular-nums">{{ index + 1 }}</td>
                                <td class="border border-gray-300 px-2 py-2 whitespace-nowrap">
                                    <RouterLink v-if="person.invoice" :to="routeUrl('customerInvoices.show', person.invoice.id)" class="text-red-600 hover:underline">{{ person.invoice.gen_id }}</RouterLink>
                                </td>
                                <td class="border border-gray-300 px-2 py-2 whitespace-nowrap">{{ person.invoice?.on_date }}</td>
                                <td class="border border-gray-300 px-2 py-2">{{ person.invoice?.department ?? '—' }}</td>
                                <td class="border border-gray-300 px-2 py-2">
                                    {{ person.name_surname }}
                                    <span v-if="person.extra_info" class="block text-xs text-gray-500">{{ person.extra_info }}</span>
                                </td>
                                <td class="border border-gray-300 px-2 py-2">{{ person.tkt_number ?? '—' }}</td>
                                <td class="border border-gray-300 px-2 py-2">
                                    {{ person.order?.product?.name ?? '—' }}
                                    <span class="block text-xs text-gray-500">{{ person.order?.supplier?.name ?? '—' }}</span>
                                </td>
                                <td class="border border-gray-300 px-2 py-2">{{ person.order?.destination?.name ?? '—' }}</td>
                                <td class="border border-gray-300 px-2 py-2 whitespace-nowrap">
                                    {{ person.order?.start_date }}<template v-if="person.order?.return_date"> – {{ person.order.return_date }}</template>
                                </td>
                                <td class="border border-gray-300 px-2 py-2 text-right tabular-nums">{{ money(person.sold_value) }}</td>
                                <td class="border border-gray-300 px-2 py-2 text-right tabular-nums">{{ money(person.buying_value) }}</td>
                                <td class="border border-gray-300 px-2 py-2 text-right tabular-nums">{{ money(person.svc) }}</td>
                            </tr>
                        </tbody>
                        <tfoot v-if="aqpInvoice.persons.length">
                            <tr class="bg-gray-50 font-semibold">
                                <td colspan="9" class="border border-gray-300 px-2 py-2 text-right">Total</td>
                                <td class="border border-gray-300 px-2 py-2 text-right tabular-nums">{{ money(aqpInvoice.totals.sold_value) }}</td>
                                <td class="border border-gray-300 px-2 py-2 text-right tabular-nums">{{ money(aqpInvoice.totals.buying_value) }}</td>
                                <td class="border border-gray-300 px-2 py-2 text-right tabular-nums">{{ money(aqpInvoice.totals.svc) }}</td>
                            </tr>
                        </tfoot>
                    </table>
                </div>
            </FullWidthBox>
        </div>

        <ConfirmDialog
            :show="confirmingDelete"
            title="Delete AQP invoice?"
            :message="aqpInvoice ? `AQP invoice ${aqpInvoice.gen_id} will be deleted. Its persons are freed and can go on another AQP invoice.` : ''"
            confirm-label="Yes, delete"
            confirm-variant="danger"
            :processing="deleting"
            @confirm="confirmDelete"
            @cancel="confirmingDelete = false"
        />
    </AppLayout>
</template>
