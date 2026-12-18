<script setup>
import {computed, onMounted, reactive, ref, watch} from 'vue';
import {RouterLink, useRoute, useRouter} from 'vue-router';
import {money} from '../../../helpers/money.js';
import api from '../../../helpers/api.js';
import {castPaginated} from '../../../types/responses.js';
import AppLayout from '../../../layouts/AppLayout.vue';
import FullWidthBox from '../../../components/FullWidthBox.vue';
import Select from '../../../components/Form/Select.vue';
import DateInput from '../../../components/Form/DateInput.vue';
import ApiPagination from '../../../components/ApiPagination.vue';
import CustomerDetails from '../../../components/CustomerDetails.vue';
import CustomerActions from './Actions.vue';
import CustomerDepartments from './Departments.vue';
import CustomerPersons from './Persons.vue';
import CustomerLumpSumInvoices from './LumpSumInvoices.vue';
import ProInvoiceActions from '../ProInvoices/Actions.vue';
import Loader from '../../../components/Loader.vue';
import {useAuthStore} from '../../../stores/auth.js';
import {useFormOptionsStore, toOptions} from '../../../stores/formOptions.js';
import {customerTransactionPath} from '../../../helpers/customerTransactions.js';
import {routeUrl} from '../../../helpers/route.js';
import {hasDepartments} from '../../../helpers/customers.js';

const route = useRoute();
const router = useRouter();
const auth = useAuthStore();
const formOptions = useFormOptionsStore();
const id = route.params.id;

const actionsOpen = ref(false);

const customer = ref(null);
const stats = ref(null);
const title = computed(() => customer.value?.full_name ?? '');

// Only load/show the transactions section for users who may view them.
const canViewTransactions = computed(() => auth.canAny(['customerTransactions.all', 'customerTransactions.own']));

// Only load/show the pro-invoices section for users who may view them.
const canViewProInvoices = computed(() => auth.can('customerProInvoices.list'));

// AQP customers have departments; show them to users who may list them.
const showDepartments = computed(() => hasDepartments(customer.value) && auth.can('customerDepartments.list'));

async function fetchSummary() {
    const {data} = await api.get(`/customers/customers/${id}/summary`);
    stats.value = data.data;
}

const statusOptions = computed(() => toOptions(formOptions.transactionStatusOptions));

const filters = reactive({from: '', to: '', status: 'open', entities: []});

const transactions = ref(null);

// Invoices and credit notes: a short part of their description (travelers,
// destination, ticket, dates), full text on hover — same as supplier bills.
const DESCRIPTION_LENGTH = 60;
function shortDescription(text) {
    return text.length > DESCRIPTION_LENGTH ? `${text.slice(0, DESCRIPTION_LENGTH).trimEnd()}...` : text;
}
const totalAmount = ref(0);
const loadingTransactions = ref(false);

// The API sends the AVAILABLE transaction-type IDs; labels come from the shared
// formOptions customerTransactionTypes (fall back to the id if not yet synced).
const availableEntityIds = ref([]);
const entityOptions = computed(() => {
    const types = formOptions.customerTransactionTypes;

    return availableEntityIds.value.map((entity) => {
        if (entity && typeof entity === 'object') {
            return {value: entity.value ?? entity.id, label: entity.label ?? entity.name};
        }

        const match = types.find((type) => (type.id ?? type.value) == entity);

        return {value: entity, label: match ? (match.name ?? match.label) : String(entity)};
    });
});

let transactionsRequest = null;

async function fetchTransactions(page = 1) {
    transactionsRequest?.abort();
    const controller = new AbortController();
    transactionsRequest = controller;
    loadingTransactions.value = true;

    try {
        const {data} = await api.get(`/customers/customers/${id}/transactions`, {
            signal: controller.signal,
            params: {
                from: filters.from || undefined,
                to: filters.to || undefined,
                status: filters.status,
                entities: filters.entities.length ? filters.entities : undefined,
                page,
            },
        });
        const pageResult = castPaginated(data);
        transactions.value = pageResult;

        totalAmount.value = pageResult.extra.total_amount;
    } catch (error) {
        if (error.code !== 'ERR_CANCELED') {
            throw error;
        }
    } finally {
        if (transactionsRequest === controller) {
            loadingTransactions.value = false;
        }
    }
}

// Pro-invoices for this customer — same table as ProInvoices/Index.vue, just
// pre-filtered by customer_id and without the search form.
const proInvoices = ref(null);
const loadingProInvoices = ref(false);
let proInvoicesRequest = null;

async function fetchProInvoices(page = 1) {
    proInvoicesRequest?.abort();
    const controller = new AbortController();
    proInvoicesRequest = controller;
    loadingProInvoices.value = true;

    try {
        const {data} = await api.get('/customers/pro-invoices', {
            signal: controller.signal,
            params: {customer_id: id, page},
        });
        proInvoices.value = castPaginated(data);
    } catch (error) {
        if (error.code !== 'ERR_CANCELED') {
            throw error;
        }
    } finally {
        if (proInvoicesRequest === controller) {
            loadingProInvoices.value = false;
        }
    }
}

// Flight/hotel info are multi-line free text; show a single trimmed line and
// keep the full value in the title tooltip (mirrors ProInvoices/Index.vue).
const oneLine = (value) => (value ? value.replace(/\s+/g, ' ').trim() : '');

// Actions side overlay for the pro-invoice row picked via the ⋯ button.
const selectedProInvoice = ref(null);

function onProInvoiceDeleted() {
    selectedProInvoice.value = null;
    fetchProInvoices(proInvoices.value?.pagination?.current_page ?? 1);
}

onMounted(async () => {
    const {data} = await api.get(`/customers/customers/${id}?transaction_filters=true`);
    customer.value = data.data;

    filters.from = customer.value.transaction_filters.from;
    filters.to = customer.value.transaction_filters.to;
    availableEntityIds.value = customer.value.transaction_filters.entities ?? [];

    fetchSummary();

    if (canViewTransactions.value) {
        await fetchTransactions();
    }

    if (canViewProInvoices.value) {
        fetchProInvoices();
    }
});

watch(filters, () => {
    if (customer.value && canViewTransactions.value) {
        fetchTransactions();
    }
});
</script>

<template>
    <AppLayout :title="title ? `Customer: ${title}` : 'Customer'" fluid>
        <div class="space-y-6">
            <FullWidthBox :title="title ? `Customer: ${title}` : 'Customer'" :collapsible="false">
                <template #actions>
                    <div class="flex items-center gap-2">
                        <RouterLink :to="routeUrl('customers.list')"
                                    class="rounded border border-gray-300 px-3 py-1 text-sm hover:bg-gray-50">Back to
                            Customers
                        </RouterLink>

                        <RouterLink
                            v-if="customer && auth.can('customerInvoices.create')"
                            :to="routeUrl('customerInvoices.create', customer.id)"
                            class="rounded bg-red-600 px-3 py-1 text-sm text-white hover:bg-red-700"
                        >
                            + Invoice
                        </RouterLink>

                        <RouterLink
                            v-if="customer && auth.can('customerLumpSumInvoices.create')"
                            :to="routeUrl('customerLumpSumInvoices.create', customer.id)"
                            class="rounded border border-red-600 px-3 py-1 text-sm text-red-700 hover:bg-red-50"
                        >
                            + Lump sum invoice
                        </RouterLink>

                        <button
                            v-if="customer"
                            type="button"
                            class="inline-flex h-8 w-8 items-center justify-center rounded border border-gray-300 bg-white text-gray-600 hover:bg-gray-50"
                            aria-label="Customer actions"
                            @click="actionsOpen = true"
                        >
                            <svg class="h-4 w-4" fill="currentColor" viewBox="0 0 24 24">
                                <circle cx="12" cy="5" r="1.8"/>
                                <circle cx="12" cy="12" r="1.8"/>
                                <circle cx="12" cy="19" r="1.8"/>
                            </svg>
                        </button>
                    </div>
                </template>

                <Loader v-if="! customer"/>

                <div v-else class="grid grid-cols-1 gap-6 lg:grid-cols-2">
                    <CustomerDetails :customer="customer" :show-view-link="false" :boxed="false"/>

                    <Loader v-if="! stats"/>

                    <div v-else class="space-y-4">
                        <div class="grid grid-cols-2 gap-4">
                            <div class="rounded-lg border p-4"
                                 :class="stats.open_balance > 0 ? 'border-amber-200 bg-amber-50' : 'border-green-200 bg-green-50'">
                                <p class="text-2xl font-bold tabular-nums">{{ money(stats.open_balance) }}</p>
                                <p class="mt-1 text-xs font-medium uppercase tracking-wide text-gray-500">Open
                                    balance</p>
                            </div>
                            <div class="rounded-lg border p-4"
                                 :class="stats.overdue_balance > 0 ? 'border-red-200 bg-red-50' : 'border-green-200 bg-green-50'">
                                <p class="text-2xl font-bold tabular-nums">{{ money(stats.overdue_balance) }}</p>
                                <p class="mt-1 text-xs font-medium uppercase tracking-wide text-gray-500">Overdue
                                    payment</p>
                            </div>
                        </div>

                        <table class="w-full border-collapse border border-gray-300 text-sm">
                            <tbody>
                            <tr>
                                <th class="border border-gray-300 bg-gray-50 px-2 py-2 text-left font-medium text-gray-600">
                                    Open payments
                                </th>
                                <td class="border border-gray-300 px-2 py-2 tabular-nums">
                                    {{ money(stats.open_payments_amount) }}
                                </td>
                            </tr>
                            <tr>
                                <th class="border border-gray-300 bg-gray-50 px-2 py-2 text-left font-medium text-gray-600">
                                    Open credit notes
                                </th>
                                <td class="border border-gray-300 px-2 py-2 tabular-nums">
                                    {{ money(stats.open_credit_notes_amount) }}
                                </td>
                            </tr>
                            </tbody>
                        </table>
                    </div>
                </div>

                <template #footer>
                    <RouterLink :to="routeUrl('customers.list')"
                                class="inline-block rounded border border-gray-300 bg-white px-3 py-1 text-sm hover:bg-gray-50">
                        Back to list
                    </RouterLink>
                </template>
            </FullWidthBox>

            <CustomerActions
                :customer="customer"
                :show="actionsOpen"
                :show-view-action="false"
                @close="actionsOpen = false"
                @deleted="router.push(routeUrl('customers.list'))"
            />

            <CustomerDepartments v-if="showDepartments" :customer="customer"/>

            <CustomerLumpSumInvoices
                v-if="customer && auth.canAny(['customerLumpSumInvoices.list', 'customerLumpSumInvoices.create'])"
                :customer="customer"
            />

            <CustomerPersons v-if="customer && auth.can('customers.show')" :customer="customer"/>

            <FullWidthBox v-if="canViewProInvoices && (! proInvoices || proInvoices.data.length > 0)" title="Pro Invoices" :collapsible="false">
                <div class="overflow-x-auto">
                    <table class="w-full border-collapse border border-gray-300 text-sm">
                        <thead>
                        <tr class="text-left text-xs uppercase text-gray-500">
                            <th class="border border-gray-300 px-2 py-2" style="width: 130px;">ID</th>
                            <th class="border border-gray-300 px-2 py-2" style="width: 100px;">Date</th>
                            <th class="border border-gray-300 px-2 py-2 text-right" style="width: 120px;">Amount</th>
                            <th class="border border-gray-300 px-2 py-2">Flight info</th>
                            <th class="border border-gray-300 px-2 py-2">Hotel info</th>
                            <th class="border border-gray-300 px-2 py-2" style="width: 150px;">Created by</th>
                            <th class="border border-gray-300 px-2 py-2 whitespace-nowrap" style="width: 150px;">Created at</th>
                            <th class="border border-gray-300 px-2 py-2 text-center" style="width: 90px;">Actions</th>
                        </tr>
                        </thead>
                        <tbody>
                        <tr v-if="loadingProInvoices || ! proInvoices">
                            <td colspan="8" class="border border-gray-300 px-2 py-2"><Loader/></td>
                        </tr>
                        <tr v-else-if="proInvoices.data.length === 0">
                            <td colspan="8" class="border border-gray-300 px-2 py-4 text-center text-gray-400">No pro-invoices found.</td>
                        </tr>
                        <tr v-for="row in (loadingProInvoices ? [] : proInvoices?.data ?? [])" :key="row.id" class="hover:bg-gray-50">
                            <td class="border border-gray-300 px-2 py-2 font-medium whitespace-nowrap">
                                <RouterLink :to="routeUrl('customerProInvoices.show', row.id)" class="text-red-700 hover:underline">{{ row.gen_id }}</RouterLink>
                            </td>
                            <td class="border border-gray-300 px-2 py-2 whitespace-nowrap">{{ row.on_date }}</td>
                            <td class="border border-gray-300 px-2 py-2 text-right tabular-nums">{{ money(row.amount) }}</td>
                            <td class="max-w-[16rem] truncate border border-gray-300 px-2 py-2 text-gray-600" :title="oneLine(row.flight_info)">{{ oneLine(row.flight_info) || '—' }}</td>
                            <td class="max-w-[16rem] truncate border border-gray-300 px-2 py-2 text-gray-600" :title="oneLine(row.hotel_info)">{{ oneLine(row.hotel_info) || '—' }}</td>
                            <td class="border border-gray-300 px-2 py-2 text-gray-600">{{ row.user?.name ?? '—' }}</td>
                            <td class="border border-gray-300 px-2 py-2 whitespace-nowrap text-gray-500">{{ row.created_at }}</td>
                            <td class="border border-gray-300 px-2 py-2 text-center">
                                <button
                                    type="button"
                                    class="inline-flex h-8 w-8 items-center justify-center rounded border border-gray-300 bg-white text-gray-600 hover:bg-gray-50"
                                    aria-label="Pro-invoice actions"
                                    @click="selectedProInvoice = row"
                                >
                                    <svg class="h-4 w-4" fill="currentColor" viewBox="0 0 24 24">
                                        <circle cx="12" cy="5" r="1.8"/>
                                        <circle cx="12" cy="12" r="1.8"/>
                                        <circle cx="12" cy="19" r="1.8"/>
                                    </svg>
                                </button>
                            </td>
                        </tr>
                        </tbody>
                    </table>
                </div>

                <ApiPagination v-if="proInvoices" :paginator="proInvoices.pagination" class="mt-4"
                               @page="fetchProInvoices"/>
            </FullWidthBox>

            <FullWidthBox v-if="canViewTransactions" title="List of all transactions" :collapsible="false">
                <div class="grid grid-cols-1 gap-3 md:grid-cols-4">
                    <DateInput v-model="filters.from" label="From date"/>
                    <DateInput v-model="filters.to" label="To date"/>
                    <Select v-model="filters.status" :options="statusOptions" label="Type" :placeholder="null"/>
                </div>

                <div class="mt-3 flex flex-wrap gap-4">
                    <label v-for="entity in entityOptions" :key="entity.value"
                           class="flex cursor-pointer items-center gap-1.5 text-sm text-gray-700">
                        <input v-model="filters.entities" type="checkbox" :value="entity.value">
                        {{ entity.label }}
                    </label>
                </div>

                <div class="mt-4 overflow-x-auto">
                    <table class="w-full border-collapse border border-gray-300 text-sm">
                        <thead>
                        <tr class="text-left text-xs uppercase text-gray-500">
                            <th class="border border-gray-300 px-2 py-2" style="width: 100px;">Date</th>
                            <th class="border border-gray-300 px-2 py-2">ID</th>
                            <th class="border border-gray-300 px-2 py-2" style="width: 120px;">Type</th>
                            <th class="border border-gray-300 px-2 py-2 text-right" style="width: 130px;">Balance</th>
                            <th class="border border-gray-300 px-2 py-2 text-right" style="width: 130px;">Amount</th>
                            <th class="border border-gray-300 px-2 py-2" style="width: 110px;">Status</th>
                            <th class="border border-gray-300 px-2 py-2" style="width: 160px;">Created by</th>
                        </tr>
                        </thead>
                        <tbody>
                        <tr v-if="loadingTransactions || ! transactions">
                            <td colspan="7" class="border border-gray-300 px-2 py-2">
                                <Loader/>
                            </td>
                        </tr>
                        <tr v-else-if="transactions.data.length === 0">
                            <td colspan="7" class="border border-gray-300 px-2 py-4 text-center text-gray-400">No
                                transactions found.
                            </td>
                        </tr>
                        <template v-if="! loadingTransactions && transactions">
                            <tr v-for="transaction in transactions.data" :key="transaction.key"
                                class="hover:bg-gray-50">
                                <td class="border border-gray-300 px-2 py-2 whitespace-nowrap">{{ transaction.date }}
                                </td>
                                <td class="border border-gray-300 px-2 py-2 font-medium">
                                    <RouterLink v-if="customerTransactionPath(transaction.type.id, transaction.id)"
                                                :to="customerTransactionPath(transaction.type.id, transaction.id)"
                                                class="text-red-600 hover:underline">{{ transaction.id }} |
                                        {{ transaction.reference }}
                                    </RouterLink>
                                    <span v-else>{{ transaction.id }} | {{ transaction.reference }}</span>
                                    <span v-if="transaction.description" class="ml-2 font-normal text-gray-500" :title="transaction.description">{{ shortDescription(transaction.description) }}</span>
                                </td>
                                <td class="border border-gray-300 px-2 py-2">{{ transaction.type.name }}{{ transaction.payment_method ? `: ${transaction.payment_method}` : '' }}</td>
                                <td class="border border-gray-300 px-2 py-2 text-right tabular-nums">
                                    {{ money(transaction.open_amount) }}
                                </td>
                                <td class="border border-gray-300 px-2 py-2 text-right tabular-nums">
                                    {{ money(transaction.amount) }}
                                </td>
                                <td class="border border-gray-300 px-2 py-2">
                                    <span v-if="transaction.is_closed" class="text-green-600">✓</span>
                                    {{ transaction.status }}
                                </td>
                                <td class="border border-gray-300 px-2 py-2 text-gray-600">{{
                                        transaction.user.name
                                    }}
                                </td>
                            </tr>
                            <tr v-if="transactions.data.length > 0" class="bg-gray-50 font-semibold">
                                <td colspan="3" class="border border-gray-300 px-2 py-2 text-right">TOTAL</td>
                                <td class="border border-gray-300 px-2 py-2 text-right tabular-nums">
                                    {{ money(transactions.extra.total_open_amount) }}
                                </td>
                                <td class="border border-gray-300 px-2 py-2 text-right tabular-nums">
                                    {{ money(transactions.extra.total_amount) }}
                                </td>
                                <td colspan="2" class="border border-gray-300 px-2 py-2"/>
                            </tr>
                        </template>
                        </tbody>
                    </table>
                </div>

                <ApiPagination v-if="transactions" :paginator="transactions.pagination" class="mt-4"
                               @page="fetchTransactions"/>
            </FullWidthBox>
        </div>

        <ProInvoiceActions
            :pro-invoice="selectedProInvoice"
            :show="Boolean(selectedProInvoice)"
            @close="selectedProInvoice = null"
            @deleted="onProInvoiceDeleted"
        />
    </AppLayout>
</template>
