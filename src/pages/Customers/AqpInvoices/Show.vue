<script setup>
import { onMounted, ref, watch } from 'vue';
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

async function downloadPdf() {
    try {
        await downloadFile(`/customers/aqp-invoices/${aqpInvoice.value.id}/pdf`, {
            fallbackName: `Fatura-${aqpInvoice.value.gen_id}.pdf`,
        });
    } catch {
        notifications.push({ type: 'error', message: 'Could not download the PDF.' });
    }
}

// Departments Excel: download it for the customer, upload it back filled in;
// the AQP invoice is then split into one per department.
const downloadingExcel = ref(false);
const uploading = ref(false);
const fileInput = ref(null);
const splitResult = ref(null);

async function downloadDepartmentsExcel() {
    downloadingExcel.value = true;

    try {
        await downloadFile(`/customers/aqp-invoices/${aqpInvoice.value.id}/departments-excel`, {
            fallbackName: `AqpInvoice-${aqpInvoice.value.gen_id}-departments.xlsx`,
        });
    } catch (error) {
        notifications.push({ type: 'error', message: error.response?.data?.errors?.customer_id?.[0] ?? 'Could not download the Excel.' });
    } finally {
        downloadingExcel.value = false;
    }
}

async function uploadDepartmentsExcel(event) {
    const file = event.target.files?.[0];
    event.target.value = '';

    if (! file) {
        return;
    }

    uploading.value = true;

    try {
        const body = new FormData();
        body.append('file', file);
        const { data } = await api.post(`/customers/aqp-invoices/${aqpInvoice.value.id}/departments-excel`, body);
        splitResult.value = castResource(data);
        await load();
    } catch (error) {
        notifications.push({ type: 'error', message: error.response?.data?.errors?.file?.[0] ?? 'Could not read the Excel.' });
    } finally {
        uploading.value = false;
    }
}

const canRegisterPayment = () => auth.can('aqpInvoices.registerPayment') && auth.can('customerPayments.create')
    && (aqpInvoice.value?.payment?.open_amount ?? 0) > 0;

const pdfItems = () => [{ label: 'Shkarko Faturen', action: downloadPdf }];

const aqpInvoice = ref(null);
const confirmingDelete = ref(false);
const deleting = ref(false);

async function load() {
    const { data } = await api.get(`/customers/aqp-invoices/${route.params.id}`);
    aqpInvoice.value = castResource(data);
}

onMounted(load);
// Links to the AQP invoices made by a split reuse this page.
watch(() => route.params.id, (id) => {
    if (id) {
        splitResult.value = null;
        load();
    }
});

// Remove one traveller from the AQP invoice (it is freed for another one);
// the totals are recalculated by reloading.
const toRemove = ref(null);
const removing = ref(false);
const canRemove = () => auth.can('aqpInvoices.edit') && (aqpInvoice.value?.persons?.length ?? 0) > 1;

async function confirmRemove() {
    if (removing.value) {
        return;
    }

    removing.value = true;

    try {
        await api.post(`/customers/aqp-invoices/${aqpInvoice.value.id}/remove-person`, { kind: toRemove.value.kind ?? 'invoice', id: toRemove.value.id });
        toRemove.value = null;
        await load();
    } catch (error) {
        notifications.push({ type: 'error', message: error.response?.data?.errors?.id?.[0] ?? 'Could not remove the traveller.' });
    } finally {
        removing.value = false;
    }
}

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
                    <Button
                        v-if="canRegisterPayment()"
                        size="sm"
                        variant="primary"
                        class="mr-2"
                        :href="routeUrl('customerPayments.create', { customer: aqpInvoice.customer.id, aqp_invoice_id: aqpInvoice.id })"
                        @click.prevent="router.push(routeUrl('customerPayments.create', { customer: aqpInvoice.customer.id, aqp_invoice_id: aqpInvoice.id }))"
                    >Register payment</Button>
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
                        <dt class="text-xs uppercase text-gray-500">Department</dt>
                        <dd class="font-medium">{{ aqpInvoice.department ?? '—' }}</dd>
                    </div>
                    <div>
                        <dt class="text-xs uppercase text-gray-500">Still open on the invoices</dt>
                        <dd class="font-medium tabular-nums" :class="aqpInvoice.payment.open_amount > 0 ? 'text-red-600' : 'text-green-700'">
                            {{ aqpInvoice.payment.open_amount > 0 ? money(aqpInvoice.payment.open_amount) : 'Paid' }}
                        </dd>
                    </div>
                    <div v-if="aqpInvoice.payment.payments.length" class="sm:col-span-2">
                        <dt class="text-xs uppercase text-gray-500">Payments</dt>
                        <dd>
                            <span v-for="(payment, index) in aqpInvoice.payment.payments" :key="payment.id">
                                <RouterLink :to="routeUrl('customerPayments.show', payment.id)" class="text-red-600 hover:underline">{{ payment.gen_id }}</RouterLink>
                                <span class="text-gray-500"> {{ payment.on_date }}, {{ money(payment.amount) }}</span><template v-if="index < aqpInvoice.payment.payments.length - 1">; </template>
                            </span>
                        </dd>
                    </div>
                    <div v-if="aqpInvoice.note" class="sm:col-span-2 lg:col-span-4">
                        <dt class="text-xs uppercase text-gray-500">Note</dt>
                        <dd class="whitespace-pre-line">{{ aqpInvoice.note }}</dd>
                    </div>
                </dl>
            </FullWidthBox>

            <FullWidthBox title="Departments" :collapsible="false">
                <p class="mb-3 text-sm text-gray-600">
                    Download the persons as Excel, send it to the customer to fill in the DEPARTMENT column, then upload it here.
                    Each department becomes its own AQP invoice. Rows left empty stay on this one.
                </p>
                <div class="flex flex-wrap items-center gap-2">
                    <Button size="sm" :loading="downloadingExcel" @click="downloadDepartmentsExcel">Download departments Excel</Button>
                    <template v-if="auth.can('aqpInvoices.edit')">
                        <Button size="sm" variant="primary" :loading="uploading" @click="fileInput?.click()">Upload filled Excel</Button>
                        <input ref="fileInput" type="file" accept=".xlsx,.xls,.csv" class="hidden" @change="uploadDepartmentsExcel">
                    </template>
                </div>
                <div v-if="splitResult" class="mt-3 rounded border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-800">
                    <p class="font-medium">Split into {{ splitResult.length }} AQP invoice{{ splitResult.length === 1 ? '' : 's' }}:</p>
                    <ul class="mt-1 list-disc pl-5">
                        <li v-for="item in splitResult" :key="item.id">
                            <RouterLink :to="routeUrl('aqpInvoices.show', item.id)" class="font-medium hover:underline">{{ item.gen_id }}</RouterLink>
                            {{ item.department ?? 'no department' }}, {{ item.persons_count }} persons
                        </li>
                    </ul>
                </div>
            </FullWidthBox>

            <FullWidthBox title="Persons" :collapsible="false">
                <div class="overflow-x-auto">
                    <table class="w-full border-collapse border border-gray-300 text-sm">
                        <thead>
                            <tr class="text-left text-xs uppercase text-gray-500">
                                <th class="border border-gray-300 px-2 py-2" style="width: 40px;">#</th>
                                <th class="border border-gray-300 px-2 py-2">Invoice</th>
                                <th class="border border-gray-300 px-2 py-2 whitespace-nowrap">Inv. date</th>
                                <th class="border border-gray-300 px-2 py-2" title="Department set on the regular invoice">Inv. department</th>
                                <th class="border border-gray-300 px-2 py-2">Traveller</th>
                                <th class="border border-gray-300 px-2 py-2">Ticket</th>
                                <th class="border border-gray-300 px-2 py-2">Product / Supplier</th>
                                <th class="border border-gray-300 px-2 py-2">Destination</th>
                                <th class="border border-gray-300 px-2 py-2 whitespace-nowrap">Travel dates</th>
                                <th class="border border-gray-300 px-2 py-2 text-right">Sold</th>
                                <th v-if="canRemove()" class="border border-gray-300 px-2 py-2" style="width: 44px;"></th>
                            </tr>
                        </thead>
                        <tbody>
                            <tr v-if="aqpInvoice.persons.length === 0">
                                <td :colspan="canRemove() ? 11 : 10" class="border border-gray-300 px-2 py-4 text-center text-gray-400">No persons on this AQP invoice.</td>
                            </tr>
                            <tr v-for="(person, index) in aqpInvoice.persons" :key="person.key ?? person.id" class="hover:bg-gray-50">
                                <td class="border border-gray-300 px-2 py-2 text-gray-500 tabular-nums">{{ index + 1 }}</td>
                                <td class="border border-gray-300 px-2 py-2 whitespace-nowrap">
                                    <RouterLink v-if="person.invoice" :to="person.kind === 'credit_note' ? routeUrl('customerCreditNotes.show', person.invoice.id) : routeUrl('customerInvoices.show', person.invoice.id)" class="text-red-600 hover:underline">{{ person.invoice.gen_id }}</RouterLink>
                                    <span v-if="person.kind === 'credit_note'" class="ml-1 rounded bg-amber-100 px-1 text-xs text-amber-800">Credit note</span>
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
                                <td class="border border-gray-300 px-2 py-2 text-right tabular-nums" :class="{ 'text-red-600': person.sold_value < 0 }">{{ money(person.sold_value) }}</td>
                                <td v-if="canRemove()" class="border border-gray-300 px-2 py-2 text-center">
                                    <button
                                        type="button"
                                        class="inline-flex h-7 w-7 items-center justify-center rounded border border-gray-300 bg-white text-gray-500 hover:border-red-300 hover:bg-red-50 hover:text-red-600"
                                        :title="`Remove ${person.name_surname} from this AQP invoice`"
                                        :aria-label="`Remove ${person.name_surname}`"
                                        @click="toRemove = person"
                                    >
                                        <svg class="h-3.5 w-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12"/></svg>
                                    </button>
                                </td>
                            </tr>
                        </tbody>
                        <tfoot v-if="aqpInvoice.persons.length">
                            <tr class="bg-gray-50 font-semibold">
                                <td colspan="9" class="border border-gray-300 px-2 py-2 text-right">Total</td>
                                <td class="border border-gray-300 px-2 py-2 text-right tabular-nums">{{ money(aqpInvoice.totals.sold_value) }}</td>
                                <td v-if="canRemove()" class="border border-gray-300"></td>
                            </tr>
                        </tfoot>
                    </table>
                </div>
            </FullWidthBox>
        </div>

        <ConfirmDialog
            :show="Boolean(toRemove)"
            title="Remove traveller?"
            :message="toRemove ? `${toRemove.name_surname} will be taken off this AQP invoice and can go on another one. The amount is recalculated.` : ''"
            confirm-label="Yes, remove"
            confirm-variant="danger"
            :processing="removing"
            @confirm="confirmRemove"
            @cancel="toRemove = null"
        />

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
