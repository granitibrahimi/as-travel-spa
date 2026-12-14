<script setup>
import { computed, onMounted } from 'vue';
import { useRoute } from 'vue-router';
import AppLayout from '../../../layouts/AppLayout.vue';
import FullWidthBox from '../../../components/FullWidthBox.vue';
import Loader from '../../../components/Loader.vue';
import { money } from '../../../helpers/money.js';
import { useReport } from '../../../composables/useReport.js';

// Opened in a new tab from an amount on the Balance Sheet report.
// GET /finance/reports/balance-sheet/breakdown?target=&date=[&compare_date=]
//   { meta: { target, label, as_of, compare_to, fiscal_year_start },
//     groups: [{ label, accounts: [{ account_id, number, name, amount, compare_amount,
//                history: { date_from, date_to }, compare_history }], total, compare_total }],
//     total: { amount, compare_amount }, figure: { amount, compare_amount } }
// Balance-sheet accounts show their own balance as on the report (liabilities
// and equity positive); Retained earnings / Profit for the year open up into
// the income and expense accounts they sum. The accounts add up to `figure`.
const route = useRoute();
const { loading, error, data, load } = useReport('/finance/reports/balance-sheet/breakdown');

const comparing = computed(() => Boolean(data.value?.meta.compare_to));
const title = computed(() => (data.value ? `${data.value.meta.label}: breakdown` : 'Balance Sheet breakdown'));

const matches = computed(() => data.value
    && Math.abs((data.value.total.amount ?? 0) - (data.value.figure.amount ?? 0)) < 0.01
    && Math.abs((data.value.total.compare_amount ?? 0) - (data.value.figure.compare_amount ?? 0)) < 0.01);

const reportLink = computed(() => ({
    name: 'financeReports.balanceSheet',
    query: { date: data.value.meta.as_of, compare_date: data.value.meta.compare_to || undefined },
}));

function amount(value) {
    return typeof value === 'number' ? money(value) : '';
}

function amountClass(value) {
    return typeof value === 'number' && value < 0 ? 'text-red-700' : '';
}

// The account's own postings (not its sub-accounts) behind that amount.
function historyLink(account, compare) {
    const history = compare ? account.compare_history : account.history;

    return {
        name: 'accounts.history',
        params: { id: account.account_id },
        query: {
            date_from: history?.date_from || undefined,
            date_to: history?.date_to || undefined,
            only_this_account: '1',
        },
    };
}

onMounted(() => load({ ...route.query }));
</script>

<template>
    <AppLayout :title="title" fluid>
        <div class="space-y-4">
            <div>
                <h1 class="text-2xl font-bold">{{ title }}</h1>
                <p v-if="data" class="text-sm text-gray-500">
                    Balance Sheet as of {{ data.meta.as_of }}<template v-if="comparing">, compared with {{ data.meta.compare_to }}</template>.
                    Click an amount to open that account's postings behind it.
                </p>
                <RouterLink v-if="data" :to="reportLink" target="_blank" class="mt-1 inline-block text-sm font-medium text-red-700 hover:underline">
                    Open the Balance Sheet for these dates
                </RouterLink>
            </div>

            <p v-if="error" class="rounded border border-red-200 bg-red-50 p-4 text-sm text-red-700">{{ error }}</p>

            <FullWidthBox v-else :collapsible="false">
                <Loader v-if="loading || ! data" />

                <template v-else>
                    <p v-if="! data.groups.length" class="text-sm text-gray-500">No accounts have a balance behind this figure.</p>

                    <div v-else class="overflow-x-auto">
                        <table class="w-full border-collapse border border-gray-300 text-sm">
                            <thead>
                                <tr class="text-left text-xs uppercase text-gray-500">
                                    <th class="border border-gray-300 px-2 py-2" style="width: 120px;">Account</th>
                                    <th class="border border-gray-300 px-2 py-2">Name</th>
                                    <th class="border border-gray-300 px-2 py-2 text-right" style="width: 170px;">{{ data.meta.as_of }}</th>
                                    <th v-if="comparing" class="border border-gray-300 px-2 py-2 text-right" style="width: 170px;">{{ data.meta.compare_to }}</th>
                                </tr>
                            </thead>
                            <tbody>
                                <template v-for="(group, groupIndex) in data.groups" :key="groupIndex">
                                    <tr class="bg-gray-50 font-semibold italic text-gray-700">
                                        <td :colspan="comparing ? 4 : 3" class="border border-gray-300 px-2 py-1.5">{{ group.label }}</td>
                                    </tr>
                                    <tr v-for="account in group.accounts" :key="account.account_id">
                                        <td class="border border-gray-300 px-2 py-1.5 tabular-nums">{{ account.number }}</td>
                                        <td class="border border-gray-300 px-2 py-1.5">{{ account.name }}</td>
                                        <td
                                            v-for="compare in (comparing ? [false, true] : [false])"
                                            :key="String(compare)"
                                            class="border border-gray-300 px-2 py-1.5 text-right tabular-nums"
                                            :class="amountClass(compare ? account.compare_amount : account.amount)"
                                        >
                                            <RouterLink :to="historyLink(account, compare)" target="_blank" class="hover:text-red-700 hover:underline" title="Open this account's postings">
                                                {{ amount(compare ? account.compare_amount : account.amount) }}
                                            </RouterLink>
                                        </td>
                                    </tr>
                                    <tr v-if="data.groups.length > 1" class="font-semibold">
                                        <td colspan="2" class="border border-gray-300 px-2 py-1.5">Total</td>
                                        <td class="border border-gray-300 px-2 py-1.5 text-right tabular-nums" :class="amountClass(group.total)">{{ amount(group.total) }}</td>
                                        <td v-if="comparing" class="border border-gray-300 px-2 py-1.5 text-right tabular-nums" :class="amountClass(group.compare_total)">{{ amount(group.compare_total) }}</td>
                                    </tr>
                                </template>
                                <tr class="bg-gray-50 font-bold">
                                    <td colspan="2" class="border border-gray-300 px-2 py-1.5">{{ data.meta.label }}</td>
                                    <td class="border border-gray-300 px-2 py-1.5 text-right tabular-nums" :class="amountClass(data.total.amount)">{{ amount(data.total.amount) }}</td>
                                    <td v-if="comparing" class="border border-gray-300 px-2 py-1.5 text-right tabular-nums" :class="amountClass(data.total.compare_amount)">{{ amount(data.total.compare_amount) }}</td>
                                </tr>
                            </tbody>
                        </table>
                    </div>

                    <p v-if="! matches" class="mt-3 rounded border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
                        These accounts add up to {{ amount(data.total.amount) }}<template v-if="comparing"> / {{ amount(data.total.compare_amount) }}</template>,
                        but the balance sheet shows {{ amount(data.figure.amount) }}<template v-if="comparing"> / {{ amount(data.figure.compare_amount) }}</template>.
                    </p>
                </template>
            </FullWidthBox>
        </div>
    </AppLayout>
</template>
