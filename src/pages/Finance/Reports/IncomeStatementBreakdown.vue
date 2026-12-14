<script setup>
import { computed, onMounted } from 'vue';
import { useRoute } from 'vue-router';
import AppLayout from '../../../layouts/AppLayout.vue';
import FullWidthBox from '../../../components/FullWidthBox.vue';
import Loader from '../../../components/Loader.vue';
import { money } from '../../../helpers/money.js';
import { useReport } from '../../../composables/useReport.js';

// Opened in a new tab from an amount on the Income Statement report.
// GET /finance/reports/income-statement/breakdown?line=&date_from=&date_to=&compare_from=&compare_to=
//   { meta: { label, columns: [current, compare], date_from, date_to, compare_from, compare_to, … },
//     groups: [{ account_type, note, accounts: [{ account_id, number, name, current, compare }], current, compare }],
//     total: { current, compare }, line: { current, compare } }
// Amounts are signed as on the income statement (expenses negative); the
// accounts add up to the figure on the report.
const route = useRoute();
const { loading, error, data, load } = useReport('/finance/reports/income-statement/breakdown');

const title = computed(() => (data.value ? `${data.value.meta.label}: breakdown` : 'Income Statement breakdown'));

const matches = computed(() => data.value
    && Math.abs((data.value.total.current ?? 0) - (data.value.line.current ?? 0)) < 0.01
    && Math.abs((data.value.total.compare ?? 0) - (data.value.line.compare ?? 0)) < 0.01);

function amount(value) {
    return typeof value === 'number' ? money(value) : '';
}

function amountClass(value) {
    return typeof value === 'number' && value < 0 ? 'text-red-700' : '';
}

// The account's own postings (not its sub-accounts) in that period.
function historyLink(account, compare) {
    const meta = data.value.meta;

    return {
        name: 'accounts.history',
        params: { id: account.account_id },
        query: {
            date_from: compare ? meta.compare_from : meta.date_from,
            date_to: compare ? meta.compare_to : meta.date_to,
            only_this_account: '1',
        },
    };
}

const reportLink = computed(() => ({
    name: 'financeReports.incomeStatement',
    query: {
        date_from: data.value.meta.date_from,
        date_to: data.value.meta.date_to,
        compare_from: data.value.meta.compare_from,
        compare_to: data.value.meta.compare_to,
    },
}));

onMounted(() => load({ ...route.query }));
</script>

<template>
    <AppLayout :title="title" fluid>
        <div class="space-y-4">
            <div>
                <h1 class="text-2xl font-bold">{{ title }}</h1>
                <p v-if="data" class="text-sm text-gray-500">
                    Income Statement, {{ data.meta.date_from }} – {{ data.meta.date_to }}, compared with {{ data.meta.compare_from }} – {{ data.meta.compare_to }}.
                    Click an amount to open that account's postings for the period.
                </p>
                <RouterLink v-if="data" :to="reportLink" target="_blank" class="mt-1 inline-block text-sm font-medium text-red-700 hover:underline">
                    Open the Income Statement for these dates
                </RouterLink>
            </div>

            <p v-if="error" class="rounded border border-red-200 bg-red-50 p-4 text-sm text-red-700">{{ error }}</p>

            <FullWidthBox v-else :collapsible="false">
                <Loader v-if="loading || ! data" />

                <template v-else>
                    <p v-if="! data.groups.length" class="text-sm text-gray-500">No accounts have amounts on this line in either period.</p>

                    <div v-else class="overflow-x-auto">
                        <table class="w-full border-collapse border border-gray-300 text-sm">
                            <thead>
                                <tr class="text-left text-xs uppercase text-gray-500">
                                    <th class="border border-gray-300 px-2 py-2" style="width: 120px;">Account</th>
                                    <th class="border border-gray-300 px-2 py-2">Name</th>
                                    <th class="border border-gray-300 px-2 py-2 text-right" style="width: 190px;">{{ data.meta.columns[0] }}</th>
                                    <th class="border border-gray-300 px-2 py-2 text-right" style="width: 190px;">{{ data.meta.columns[1] }}</th>
                                </tr>
                            </thead>
                            <tbody>
                                <template v-for="group in data.groups" :key="group.account_type_id">
                                    <tr class="bg-gray-50 font-semibold italic text-gray-700">
                                        <td colspan="4" class="border border-gray-300 px-2 py-1.5">
                                            {{ group.account_type }}<span v-if="group.note" class="ml-2 text-xs font-normal not-italic text-gray-500">Note {{ group.note }}</span>
                                        </td>
                                    </tr>
                                    <tr v-for="account in group.accounts" :key="account.account_id">
                                        <td class="border border-gray-300 px-2 py-1.5 tabular-nums">{{ account.number }}</td>
                                        <td class="border border-gray-300 px-2 py-1.5">{{ account.name }}</td>
                                        <td v-for="compare in [false, true]" :key="String(compare)" class="border border-gray-300 px-2 py-1.5 text-right tabular-nums" :class="amountClass(compare ? account.compare : account.current)">
                                            <RouterLink :to="historyLink(account, compare)" target="_blank" class="hover:text-red-700 hover:underline" title="Open this account's postings for the period">
                                                {{ amount(compare ? account.compare : account.current) }}
                                            </RouterLink>
                                        </td>
                                    </tr>
                                    <tr v-if="data.groups.length > 1" class="font-semibold">
                                        <td colspan="2" class="border border-gray-300 px-2 py-1.5">Total {{ group.account_type }}</td>
                                        <td class="border border-gray-300 px-2 py-1.5 text-right tabular-nums" :class="amountClass(group.current)">{{ amount(group.current) }}</td>
                                        <td class="border border-gray-300 px-2 py-1.5 text-right tabular-nums" :class="amountClass(group.compare)">{{ amount(group.compare) }}</td>
                                    </tr>
                                </template>
                                <tr class="bg-gray-50 font-bold">
                                    <td colspan="2" class="border border-gray-300 px-2 py-1.5">{{ data.meta.label }}</td>
                                    <td class="border border-gray-300 px-2 py-1.5 text-right tabular-nums" :class="amountClass(data.total.current)">{{ amount(data.total.current) }}</td>
                                    <td class="border border-gray-300 px-2 py-1.5 text-right tabular-nums" :class="amountClass(data.total.compare)">{{ amount(data.total.compare) }}</td>
                                </tr>
                            </tbody>
                        </table>
                    </div>

                    <p v-if="! matches" class="mt-3 rounded border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
                        These accounts add up to {{ amount(data.total.current) }} / {{ amount(data.total.compare) }}, but the income statement shows {{ amount(data.line.current) }} / {{ amount(data.line.compare) }}.
                    </p>
                </template>
            </FullWidthBox>
        </div>
    </AppLayout>
</template>
