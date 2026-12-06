<script setup>
import { ref } from 'vue';
import { RouterLink, useRouter } from 'vue-router';
import { money } from '../../../helpers/money';
import api from '../../../helpers/api';
import { routeUrl } from '../../../helpers/route.js';
import { castPaginated } from '../../../types/responses.js';
import { downloadFile, openFileInNewTab } from '../../../helpers/download.js';
import { useNotificationsStore } from '../../../stores/notifications';
import { useListFilters } from '../../../composables/useListFilters.js';
import { useAuthStore } from '../../../stores/auth';
import AppLayout from '../../../layouts/AppLayout.vue';
import FullWidthBox from '../../../components/FullWidthBox.vue';
import Button from '../../../components/Button.vue';
import InputText from '../../../components/Form/InputText.vue';
import DateInput from '../../../components/Form/DateInput.vue';
import AsyncSelect from '../../../components/Form/AsyncSelect.vue';
import FiltersButton from '../../../components/FiltersButton.vue';
import FiltersPanel from '../../../components/FiltersPanel.vue';
import DropdownMenu from '../../../components/DropdownMenu.vue';
import ConfirmDialog from '../../../components/ConfirmDialog.vue';
import ApiPagination from '../../../components/ApiPagination.vue';
import Loader from '../../../components/Loader.vue';

// Protokolimi: every sent invoice (AQP invoices and invoices printed one by
// one) and whether its signed, protocoled copy has been uploaded.
const auth = useAuthStore();
const router = useRouter();
const notifications = useNotificationsStore();

const { filters, response: apiResponse, loading, showFilters, activeCount, apply, clear, goToPage, reload } = useListFilters(
    { status: 'missing', q: '', customer_id: null, customer_name: '', from: '', to: '' },
    async (params, { signal }) => castPaginated((await api.get('/customers/aqp-protocols', { params, signal })).data),
    { urlOnly: ['customer_name'] },
);

const tabs = [
    { key: 'missing', label: 'Not uploaded' },
    { key: 'uploaded', label: 'Uploaded' },
    { key: 'all', label: 'All' },
];

function setTab(key) {
    filters.status = key;
    apply();
}

const invoiceLink = (row) => (row.type === 'aqp' ? routeUrl('aqpInvoices.show', row.id) : routeUrl('customerInvoices.show', row.id));

const toDelete = ref(null);
const deleting = ref(false);

async function confirmDelete() {
    if (deleting.value) {
        return;
    }

    deleting.value = true;

    try {
        await api.delete(`/customers/aqp-protocols/documents/${toDelete.value.document_id}`);
        toDelete.value = null;
        await reload();
    } finally {
        deleting.value = false;
    }
}

async function download(row) {
    try {
        await downloadFile(`/customers/aqp-protocols/documents/${row.document_id}/pdf`, { fallbackName: `Fatura-${row.gen_id}-protokoluar.pdf` });
    } catch {
        notifications.push({ type: 'error', message: 'Could not download the signed copy.' });
    }
}

const rowActions = (row) => (row.document_id ? [
    { label: 'View signed copy', action: () => openFileInNewTab(`/customers/aqp-protocols/documents/${row.document_id}/pdf`) },
    { label: 'Download signed copy', action: () => download(row) },
    ...(auth.can('aqpProtocols.delete') ? [{ label: 'Delete signed copy', danger: true, action: () => (toDelete.value = row) }] : []),
] : []);
</script>

<template>
    <AppLayout title="Protokolimi" fluid>
        <FullWidthBox title="Protokolimi" :collapsible="false">
            <template #actions>
                <Button v-if="auth.can('aqpProtocols.upload')" variant="primary" size="sm" :href="routeUrl('aqpProtocols.upload')" @click.prevent="router.push(routeUrl('aqpProtocols.upload'))">Upload signed scan</Button>
                <FiltersButton v-model="showFilters" :count="activeCount" class="ml-2" />
            </template>

            <div class="mb-3 flex flex-wrap gap-2">
                <button
                    v-for="tab in tabs"
                    :key="tab.key"
                    type="button"
                    class="rounded border px-3 py-1 text-sm"
                    :class="filters.status === tab.key ? 'border-red-600 bg-red-600 text-white' : 'border-gray-300 bg-white text-gray-700 hover:bg-gray-50'"
                    @click="setTab(tab.key)"
                >
                    {{ tab.label }}
                    <span class="ml-1 opacity-80">({{ apiResponse?.extra?.counts?.[tab.key] ?? '…' }})</span>
                </button>
            </div>

            <FiltersPanel :open="showFilters">
                <form class="grid grid-cols-1 gap-3 md:grid-cols-4" @submit.prevent="apply">
                    <InputText v-model="filters.q" label="Invoice number" />
                    <AsyncSelect
                        :key="filters.customer_id ?? 'none'"
                        v-model="filters.customer_id"
                        label="Customer"
                        url="customers/aqp-invoices/customers"
                        placeholder="All customers"
                        :initial-option="filters.customer_id ? { name: filters.customer_name } : null"
                        @change="(option) => (filters.customer_name = option?.label ?? '')"
                    />
                    <DateInput v-model="filters.from" label="Invoice date from" />
                    <DateInput v-model="filters.to" label="Invoice date to" />
                    <div class="flex items-end gap-2 md:col-span-4">
                        <Button type="submit" variant="primary" :loading="loading">Filter</Button>
                        <Button type="button" @click="clear">Clear</Button>
                    </div>
                </form>
            </FiltersPanel>

            <div class="overflow-x-auto">
                <table class="w-full border-collapse border border-gray-300 text-sm">
                    <thead>
                        <tr class="text-left text-xs uppercase text-gray-500">
                            <th class="border border-gray-300 px-2 py-2" style="width: 150px;">Invoice</th>
                            <th class="border border-gray-300 px-2 py-2" style="width: 90px;">Type</th>
                            <th class="border border-gray-300 px-2 py-2">Customer</th>
                            <th class="border border-gray-300 px-2 py-2 whitespace-nowrap" style="width: 110px;">Date</th>
                            <th class="border border-gray-300 px-2 py-2 text-right" style="width: 120px;">Amount</th>
                            <th class="border border-gray-300 px-2 py-2" style="width: 130px;">Signed copy</th>
                            <th class="border border-gray-300 px-2 py-2 whitespace-nowrap" style="width: 110px;">Signed on</th>
                            <th class="border border-gray-300 px-2 py-2 whitespace-nowrap" style="width: 140px;">Uploaded at</th>
                            <th class="border border-gray-300 px-2 py-2 text-center" style="width: 80px;">Actions</th>
                        </tr>
                    </thead>
                    <tbody>
                        <tr v-if="loading || ! apiResponse">
                            <td colspan="9" class="border border-gray-300 px-2 py-2"><Loader /></td>
                        </tr>
                        <tr v-else-if="apiResponse.data.length === 0">
                            <td colspan="9" class="border border-gray-300 px-2 py-4 text-center text-gray-400">No invoices found.</td>
                        </tr>
                        <tr v-for="row in (loading ? [] : apiResponse?.data ?? [])" :key="`${row.type}-${row.id}`" class="hover:bg-gray-50">
                            <td class="border border-gray-300 px-2 py-2 font-medium">
                                <RouterLink :to="invoiceLink(row)" class="text-red-600 hover:underline">{{ row.gen_id }}</RouterLink>
                            </td>
                            <td class="border border-gray-300 px-2 py-2">{{ row.type === 'aqp' ? 'AQP' : 'Invoice' }}</td>
                            <td class="border border-gray-300 px-2 py-2">{{ row.customer?.name ?? '—' }}</td>
                            <td class="border border-gray-300 px-2 py-2 whitespace-nowrap">{{ row.on_date }}</td>
                            <td class="border border-gray-300 px-2 py-2 text-right tabular-nums">{{ money(row.amount) }}</td>
                            <td class="border border-gray-300 px-2 py-2">
                                <span v-if="row.document_id" class="rounded bg-green-100 px-2 py-0.5 text-xs font-medium text-green-800">Uploaded</span>
                                <span v-else class="rounded bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800">Not uploaded</span>
                            </td>
                            <td class="border border-gray-300 px-2 py-2 whitespace-nowrap">{{ row.signed_on ?? '—' }}</td>
                            <td class="border border-gray-300 px-2 py-2 whitespace-nowrap">{{ row.uploaded_at ?? '—' }}</td>
                            <td class="border border-gray-300 px-2 py-2 text-center">
                                <DropdownMenu v-if="row.document_id" :items="rowActions(row)" />
                            </td>
                        </tr>
                    </tbody>
                </table>
            </div>

            <ApiPagination v-if="apiResponse" :paginator="apiResponse.pagination" class="mt-4" @page="goToPage" />
        </FullWidthBox>

        <ConfirmDialog
            :show="Boolean(toDelete)"
            title="Delete signed copy?"
            :message="toDelete ? `The signed copy of ${toDelete.gen_id} will be deleted and it will show as not uploaded.` : ''"
            confirm-label="Yes, delete"
            confirm-variant="danger"
            :processing="deleting"
            @confirm="confirmDelete"
            @cancel="toDelete = null"
        />
    </AppLayout>
</template>
