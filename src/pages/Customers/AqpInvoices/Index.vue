<script setup>
import { computed, ref } from 'vue';
import { RouterLink, useRouter } from 'vue-router';
import { money } from '../../../helpers/money';
import api from '../../../helpers/api';
import { routeUrl } from '../../../helpers/route.js';
import { castPaginated } from '../../../types/responses.js';
import { downloadFile } from '../../../helpers/download.js';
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

const auth = useAuthStore();
const router = useRouter();
const notifications = useNotificationsStore();

const { filters, response: apiResponse, loading, showFilters, activeCount, apply, clear, goToPage, reload } = useListFilters(
    { q: '', customer_id: null, customer_name: '', from: '', to: '', department: '' },
    async (params, { signal }) => castPaginated((await api.get('/customers/aqp-invoices', { params, signal })).data),
    // The customer's name rides along in the URL so the picker can show it again on Back.
    { urlOnly: ['customer_name'] },
);

const toDelete = ref(null);
const deleting = ref(false);

async function confirmDelete() {
    if (deleting.value) {
        return;
    }

    deleting.value = true;

    try {
        await api.delete(`/customers/aqp-invoices/${toDelete.value.id}`);
        toDelete.value = null;
        await reload();
    } finally {
        deleting.value = false;
    }
}

// PDF layouts come from the API (one per institution).
const pdfVersions = computed(() => apiResponse.value?.extra?.pdf_versions ?? []);

async function downloadPdf(aqpInvoice, version) {
    try {
        await downloadFile(`/customers/aqp-invoices/${aqpInvoice.id}/pdf`, {
            fallbackName: `AqpInvoice-${aqpInvoice.gen_id}-${version.key}.pdf`,
            config: { params: { version: version.key } },
        });
    } catch {
        notifications.push({ type: 'error', message: 'Could not download the PDF.' });
    }
}

const rowActions = (aqpInvoice) => [
    ...(auth.can('aqpInvoices.show') ? [{ label: 'View', href: routeUrl('aqpInvoices.show', aqpInvoice.id) }] : []),
    ...(auth.can('aqpInvoices.edit') ? [{ label: 'Edit', href: routeUrl('aqpInvoices.edit', aqpInvoice.id) }] : []),
    ...(auth.canAny(['aqpInvoices.show', 'aqpInvoices.edit']) ? pdfVersions.value.map((version) => ({ label: `PDF: ${version.label}`, action: () => downloadPdf(aqpInvoice, version) })) : []),
    ...(auth.can('aqpInvoices.delete') ? [{ label: 'Delete', danger: true, action: () => (toDelete.value = aqpInvoice) }] : []),
];
</script>

<template>
    <AppLayout title="AQP Invoices" fluid>
        <FullWidthBox title="AQP Invoices" :collapsible="false">
            <template #actions>
                <Button v-if="auth.can('aqpInvoices.create')" variant="primary" size="sm" :href="routeUrl('aqpInvoices.create')" @click.prevent="router.push(routeUrl('aqpInvoices.create'))">New AQP invoice</Button>
                <FiltersButton v-model="showFilters" :count="activeCount" class="ml-2" />
            </template>

            <FiltersPanel :open="showFilters">
                <form class="grid grid-cols-1 gap-3 md:grid-cols-4" @submit.prevent="apply">
                    <InputText v-model="filters.q" label="Search" placeholder="Gen ID, customer…" />
                    <!-- AsyncSelect only reads initialOption on mount, so re-key it whenever the value changes (restore/clear). -->
                    <AsyncSelect
                        :key="filters.customer_id ?? 'none'"
                        v-model="filters.customer_id"
                        label="Customer"
                        url="customers/aqp-invoices/customers"
                        placeholder="All customers"
                        :initial-option="filters.customer_id ? { name: filters.customer_name } : null"
                        @change="(option) => (filters.customer_name = option?.label ?? '')"
                    />
                    <DateInput v-model="filters.from" label="From" />
                    <DateInput v-model="filters.to" label="To" />
                    <div>
                        <InputText v-model="filters.department" label="Department" placeholder="Any department" list="aqp-departments" />
                        <datalist id="aqp-departments">
                            <option v-for="department in apiResponse?.extra?.departments ?? []" :key="department" :value="department" />
                        </datalist>
                    </div>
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
                            <th class="border border-gray-300 px-2 py-2" style="width: 130px;">Gen ID</th>
                            <th class="border border-gray-300 px-2 py-2">Customer</th>
                            <th class="border border-gray-300 px-2 py-2">Department</th>
                            <th class="border border-gray-300 px-2 py-2 whitespace-nowrap" style="width: 110px;">Date</th>
                            <th class="border border-gray-300 px-2 py-2 text-right" style="width: 90px;">Persons</th>
                            <th class="border border-gray-300 px-2 py-2 text-right" style="width: 130px;">Amount</th>
                            <th class="border border-gray-300 px-2 py-2">Created by</th>
                            <th class="border border-gray-300 px-2 py-2 whitespace-nowrap" style="width: 140px;">Created at</th>
                            <th class="border border-gray-300 px-2 py-2 text-center" style="width: 80px;">Actions</th>
                        </tr>
                    </thead>
                    <tbody>
                        <tr v-if="loading || ! apiResponse">
                            <td colspan="9" class="border border-gray-300 px-2 py-2"><Loader /></td>
                        </tr>
                        <tr v-else-if="apiResponse.data.length === 0">
                            <td colspan="9" class="border border-gray-300 px-2 py-4 text-center text-gray-400">No AQP invoices found.</td>
                        </tr>
                        <tr v-for="aqpInvoice in (loading ? [] : apiResponse?.data ?? [])" :key="aqpInvoice.id" class="hover:bg-gray-50">
                            <td class="border border-gray-300 px-2 py-2 font-medium">
                                <RouterLink v-if="auth.can('aqpInvoices.show')" :to="routeUrl('aqpInvoices.show', aqpInvoice.id)" class="text-red-600 hover:underline">{{ aqpInvoice.gen_id }}</RouterLink>
                                <span v-else>{{ aqpInvoice.gen_id }}</span>
                            </td>
                            <td class="border border-gray-300 px-2 py-2">{{ aqpInvoice.customer?.name ?? '—' }}</td>
                            <td class="border border-gray-300 px-2 py-2">{{ aqpInvoice.department ?? '—' }}</td>
                            <td class="border border-gray-300 px-2 py-2 whitespace-nowrap">{{ aqpInvoice.on_date }}</td>
                            <td class="border border-gray-300 px-2 py-2 text-right tabular-nums">{{ aqpInvoice.persons_count }}</td>
                            <td class="border border-gray-300 px-2 py-2 text-right tabular-nums">{{ money(aqpInvoice.amount) }}</td>
                            <td class="border border-gray-300 px-2 py-2">{{ aqpInvoice.created_by?.name ?? '—' }}</td>
                            <td class="border border-gray-300 px-2 py-2 whitespace-nowrap">{{ aqpInvoice.created_at }}</td>
                            <td class="border border-gray-300 px-2 py-2 text-center">
                                <DropdownMenu :items="rowActions(aqpInvoice)" />
                            </td>
                        </tr>
                    </tbody>
                </table>
            </div>

            <ApiPagination v-if="apiResponse" :paginator="apiResponse.pagination" class="mt-4" @page="goToPage" />
        </FullWidthBox>

        <ConfirmDialog
            :show="Boolean(toDelete)"
            title="Delete AQP invoice?"
            :message="toDelete ? `AQP invoice ${toDelete.gen_id} will be deleted. Its persons are freed and can go on another AQP invoice.` : ''"
            confirm-label="Yes, delete"
            confirm-variant="danger"
            :processing="deleting"
            @confirm="confirmDelete"
            @cancel="toDelete = null"
        />
    </AppLayout>
</template>
