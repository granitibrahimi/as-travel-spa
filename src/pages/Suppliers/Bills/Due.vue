<script setup>
import { computed, ref } from 'vue';
import { RouterLink } from 'vue-router';
import { useAuthStore } from '../../../stores/auth.js';
import { useFormOptionsStore } from '../../../stores/formOptions.js';
import { money } from '../../../helpers/money.js';
import api, { getUsersAutosuggestEndpoint } from '../../../helpers/api.js';
import routeUrl from '../../../helpers/route.js';
import { downloadFile } from '../../../helpers/download';
import { castPaginated } from '../../../types/responses.js';
import { useListFilters } from '../../../composables/useListFilters.js';
import AppLayout from '../../../layouts/AppLayout.vue';
import FiltersButton from '../../../components/FiltersButton.vue';
import FiltersPanel from '../../../components/FiltersPanel.vue';
import FullWidthBox from '../../../components/FullWidthBox.vue';
import Button from '../../../components/Button.vue';
import InputText from '../../../components/Form/InputText.vue';
import DateInput from '../../../components/Form/DateInput.vue';
import AsyncSelect from '../../../components/Form/AsyncSelect.vue';
import SearchSelect from '../../../components/Form/SearchSelect.vue';
import ApiPagination from '../../../components/ApiPagination.vue';
import Loader from '../../../components/Loader.vue';

const auth = useAuthStore();
const formOptions = useFormOptionsStore();

const parentDestinationOptions = computed(() =>
    formOptions.parentDestinations.map((pd) => ({ value: pd.value ?? pd.id, label: pd.label ?? pd.name })),
);

const { filters, applied, response: apiResponse, loading, showFilters, activeCount, apply, clear, goToPage } = useListFilters(
    { q: '', supplier: null, supplier_name: '', agent: null, agent_name: '', parent_destination: null, due_from: '', due_to: '' },
    async (params, { signal }) => castPaginated((await api.get('/suppliers/bills/due', { params, signal })).data),
    // Picker labels ride along in the URL so the pickers can show them again on Back.
    { urlOnly: ['supplier_name', 'agent_name'] },
);

// Excel of every due bill matching the applied filters (all pages).
const exporting = ref(false);

async function exportExcel() {
    if (exporting.value) {
        return;
    }
    exporting.value = true;
    try {
        await downloadFile('/suppliers/bills/due/excel', { fallbackName: 'due-bills.xlsx', config: { params: applied.value } });
    } finally {
        exporting.value = false;
    }
}
</script>

<template>
    <AppLayout title="Due Bills" fluid>
        <div v-if="auth.canAny(['supplierBills.listAllDue', 'supplierBills.listOwnDue'])" class="space-y-6">
            <FullWidthBox title="Due bills" :collapsible="false">
                <template #actions>
                    <button
                        type="button"
                        class="mr-2 rounded border border-gray-300 bg-white px-3 py-1 text-sm hover:bg-gray-50 disabled:opacity-50"
                        :disabled="exporting"
                        @click="exportExcel"
                    >{{ exporting ? 'Exporting…' : 'Export Excel' }}</button>
                    <FiltersButton v-model="showFilters" :count="activeCount" />
                </template>

                <FiltersPanel :open="showFilters">
                    <form class="grid grid-cols-1 gap-3 md:grid-cols-3" @submit.prevent="apply">
                        <InputText v-model="filters.q" label="Search" placeholder="Bill ID or reference…" />
                        <!-- AsyncSelect only reads initialOption on mount, so re-key it whenever the value changes (restore/clear). -->
                        <AsyncSelect
                            :key="`supplier-${filters.supplier ?? 'none'}`"
                            v-model="filters.supplier"
                            url="/suppliers/suppliers/autosuggest"
                            label="Supplier"
                            placeholder="All suppliers"
                            :initial-option="filters.supplier ? { name: filters.supplier_name } : null"
                            @change="(option) => (filters.supplier_name = option?.label ?? '')"
                        />
                        <AsyncSelect
                            :key="`agent-${filters.agent ?? 'none'}`"
                            v-model="filters.agent"
                            :url="getUsersAutosuggestEndpoint()"
                            label="Agent"
                            placeholder="All agents"
                            :initial-option="filters.agent ? { name: filters.agent_name } : null"
                            @change="(option) => (filters.agent_name = option?.label ?? '')"
                        />
                        <SearchSelect v-model="filters.parent_destination" :options="parentDestinationOptions" label="Parent Destination" placeholder="All" />
                        <DateInput v-model="filters.due_from" label="Due from" />
                        <DateInput v-model="filters.due_to" label="Due to" />
                        <div class="flex items-end gap-2 md:col-span-3">
                            <Button type="submit" variant="primary" :loading="loading">Filter</Button>
                            <Button type="button" @click="clear">Clear</Button>
                        </div>
                    </form>
                </FiltersPanel>

                <div class="overflow-x-auto">
                    <table class="w-full border-collapse border border-gray-300 text-sm">
                        <thead>
                            <tr class="text-left text-xs uppercase text-gray-500">
                                <th class="border border-gray-300 px-2 py-2" style="width: 140px;">Bill</th>
                                <th class="border border-gray-300 px-2 py-2" style="width: 110px;">Due date</th>
                                <th class="border border-gray-300 px-2 py-2 text-center" style="width: 90px;">Overdue</th>
                                <th class="border border-gray-300 px-2 py-2">Supplier</th>
                                <th class="border border-gray-300 px-2 py-2">Reference</th>
                                <th class="border border-gray-300 px-2 py-2" style="width: 130px;">Invoice</th>
                                <th class="border border-gray-300 px-2 py-2">Destination</th>
                                <th class="border border-gray-300 px-2 py-2" style="width: 150px;">Agent</th>
                                <th class="border border-gray-300 px-2 py-2 text-right" style="width: 120px;">Amount</th>
                                <th class="border border-gray-300 px-2 py-2 text-right" style="width: 120px;">Open</th>
                            </tr>
                        </thead>
                        <tbody>
                            <tr v-if="loading || ! apiResponse">
                                <td colspan="10" class="border border-gray-300 px-2 py-2"><Loader /></td>
                            </tr>
                            <tr v-else-if="apiResponse.data.length === 0">
                                <td colspan="10" class="border border-gray-300 px-2 py-4 text-center text-gray-400">No due bills found.</td>
                            </tr>
                            <tr v-for="bill in (loading ? [] : apiResponse?.data ?? [])" :key="bill.id" class="hover:bg-gray-50">
                                <td class="border border-gray-300 px-2 py-2 font-medium">
                                    <RouterLink v-if="auth.can('supplierBills.show')" :to="routeUrl('supplierBills.show', bill.id)" class="text-red-700 hover:underline">{{ bill.gen_id ?? `#${bill.id}` }}</RouterLink>
                                    <span v-else>{{ bill.gen_id ?? `#${bill.id}` }}</span>
                                </td>
                                <td class="border border-gray-300 px-2 py-2 whitespace-nowrap">{{ bill.due_date }}</td>
                                <td class="border border-gray-300 px-2 py-2 text-center">
                                    <span v-if="bill.days_overdue > 0" class="rounded bg-red-100 px-2 py-0.5 text-xs font-medium text-red-700">{{ bill.days_overdue }}d</span>
                                    <span v-else-if="bill.days_until_due > 0" class="rounded bg-gray-100 px-2 py-0.5 text-xs font-medium text-gray-700">in {{ bill.days_until_due }}d</span>
                                    <span v-else class="rounded bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-700">Today</span>
                                </td>
                                <td class="border border-gray-300 px-2 py-2">
                                    <a v-if="bill.supplier" :href="routeUrl('suppliers.show', bill.supplier.id)" target="_blank" rel="noopener" class="text-red-700 hover:underline">{{ bill.supplier.name }}</a>
                                    <span v-else>-</span>
                                </td>
                                <td class="border border-gray-300 px-2 py-2 text-gray-600">{{ bill.reference || '-' }}</td>
                                <td class="border border-gray-300 px-2 py-2">
                                    <RouterLink v-if="bill.customer_invoice" :to="routeUrl('customerInvoices.show', bill.customer_invoice.id)" class="text-red-700 hover:underline">{{ bill.customer_invoice.gen_id }}</RouterLink>
                                    <span v-else class="text-gray-400">-</span>
                                </td>
                                <td class="border border-gray-300 px-2 py-2 text-gray-600">{{ bill.destination ?? '-' }}</td>
                                <td class="border border-gray-300 px-2 py-2 text-gray-600">{{ bill.agent ?? '-' }}</td>
                                <td class="border border-gray-300 px-2 py-2 text-right tabular-nums">{{ money(bill.amount) }}</td>
                                <td class="border border-gray-300 px-2 py-2 text-right font-medium tabular-nums">{{ money(bill.open_amount) }}</td>
                            </tr>
                        </tbody>
                    </table>
                </div>

                <ApiPagination v-if="apiResponse" :paginator="apiResponse.pagination" class="mt-4" @page="goToPage" />
            </FullWidthBox>
        </div>
    </AppLayout>
</template>
