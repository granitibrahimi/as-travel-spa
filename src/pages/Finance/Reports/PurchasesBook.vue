<script setup>
import { computed, onMounted, ref } from 'vue';
import { RouterLink } from 'vue-router';
import AppLayout from '../../../layouts/AppLayout.vue';
import FullWidthBox from '../../../components/FullWidthBox.vue';
import Button from '../../../components/Button.vue';
import DateInput from '../../../components/Form/DateInput.vue';
import Select from '../../../components/Form/Select.vue';
import Loader from '../../../components/Loader.vue';
import { money } from '../../../helpers/money.js';
import { startOfMonthApiDate, todayApiDate } from '../../../helpers/date.js';
import { useReport } from '../../../composables/useReport.js';
import { downloadFile } from '../../../helpers/download.js';
import { useNotificationsStore } from '../../../stores/notifications.js';

// GET /finance/reports/purchases-book?from=d.m.Y&to=d.m.Y&group=0|1 — group 0
// "Single Line" (one row per bill / credit note), 1 "Monthly Sum" (one row per
// supplier per month). BSP rows are always the weekly operational calendar
// payments; outland suppliers come back with unique_nr 8 and no VAT nr. Both
// this and the excel endpoint validate from/to — useReport surfaces that as
// field-level `errors` (from.errors, to.errors) shown under the inputs.
// Response shape: { data: { items: [
//   { nr, date, reference, customer, unique_nr, vat_nr, price } ] } } — supplier
// bills (positive price) and supplier credit notes (negative), merged; no
// server-side total, so it's summed client-side below.
const { loading, error, errors, data, load } = useReport('/finance/reports/purchases-book');
// "Purchase Report" tab: GET /finance/reports/purchases-book/accounts?from&to ->
// { data: { rows: [{ account_id, number, name, amount }], total, book_total,
//   bsp_documents, bsp_payments, difference } } — amounts per account. BSP
// bills/credit notes are on their accounts; the BSP weekly payments (what the
// book lists for BSP) are info only, not in the total.
const report = useReport('/finance/reports/purchases-book/accounts');
const tab = ref('book');
const reportData = computed(() => report.data.value);
const reportRows = computed(() => reportData.value?.rows ?? []);
const reconciliationLines = computed(() => {
    const r = reportData.value?.reconciliation;

    if (! r) {
        return [];
    }

    return [
        { label: 'Purchases Book total (Single Line)', value: r.book_single },
        { label: 'Purchases Book total (Monthly Sum)', value: r.book_grouped },
        { label: 'Single Line minus Monthly Sum', value: r.book_single_vs_grouped, diff: true, strong: true },
        { label: 'Purchase Report total (accounts)', value: r.report_total },
        { label: 'Report minus Purchases Book', value: r.report_vs_book, diff: true, strong: true },
        { label: 'BSP by lines (bills minus credit notes)', value: r.bsp_lines },
        { label: 'BSP by payment (weekly rows in the book)', value: r.bsp_payments },
        { label: 'BSP lines minus payments', value: r.bsp_lines_vs_payments, diff: true, strong: true },
        { label: 'Difference not from BSP', value: r.not_from_bsp, diff: true, strong: true },
    ];
});
const notifications = useNotificationsStore();

const from = ref(startOfMonthApiDate());
const to = ref(todayApiDate());
const group = ref(0);
const groupOptions = [
    { value: 0, label: 'Single Line' },
    { value: 1, label: 'Monthly Sum' },
];

const downloading = ref(false);

const items = computed(() => data.value?.items ?? []);
const total = computed(() => items.value.reduce((sum, row) => sum + Number(row.price ?? 0), 0));

function filters() {
    return {
        from: from.value || undefined,
        to: to.value || undefined,
        group: group.value,
    };
}

// Dates the shown Purchase Report was loaded with, for the account links.
const reportRange = ref({ from: null, to: null });

// The account's own postings for the report's dates (opens in a new tab).
function accountHistoryLink(row) {
    return {
        name: 'accounts.history',
        params: { id: row.account_id },
        query: {
            date_from: reportRange.value.from || undefined,
            date_to: reportRange.value.to || undefined,
            only_this_account: '1',
        },
    };
}

function preview() {
    if (tab.value === 'accounts') {
        reportRange.value = { from: from.value, to: to.value };
        report.load({ from: from.value || undefined, to: to.value || undefined });
    } else {
        load(filters());
    }
}

function switchTab(value) {
    tab.value = value;
    preview();
}

async function downloadExcel() {
    if (downloading.value) {
        return;
    }

    downloading.value = true;
    errors.value = {};

    try {
        const isAccounts = tab.value === 'accounts';
        await downloadFile(isAccounts ? '/finance/reports/purchases-book/accounts/excel' : '/finance/reports/purchases-book/excel', {
            fallbackName: isAccounts ? 'purchase-report.xlsx' : 'purchases-book.xlsx',
            config: { params: filters() },
        });
    } catch (e) {
        if (e.response?.status === 422) {
            errors.value = Object.fromEntries(
                Object.entries(e.response.data.errors ?? {}).map(([field, messages]) => [field, messages[0]]),
            );
            notifications.push({ type: 'error', message: e.response.data.message ?? 'Please fix the errors below.' });
        } else {
            notifications.push({ type: 'error', message: 'Could not export the report.' });
        }
    } finally {
        downloading.value = false;
    }
}

onMounted(preview);
</script>

<template>
    <AppLayout title="Purchases Book" fluid>
        <div class="space-y-4">
            <h1 class="text-2xl font-bold">Purchases Book <span class="text-gray-400">(Libri i Blerjeve)</span></h1>

            <div class="flex gap-2 border-b border-gray-200">
                <button type="button" class="-mb-px border-b-2 px-4 py-2 text-sm font-medium"
                        :class="tab === 'book' ? 'border-red-600 text-red-700' : 'border-transparent text-gray-500 hover:text-gray-700'"
                        @click="switchTab('book')">Purchases Book</button>
                <button type="button" class="-mb-px border-b-2 px-4 py-2 text-sm font-medium"
                        :class="tab === 'accounts' ? 'border-red-600 text-red-700' : 'border-transparent text-gray-500 hover:text-gray-700'"
                        @click="switchTab('accounts')">Purchase Report</button>
            </div>

            <FullWidthBox title="Filters" :collapsible="false">
                <div class="flex flex-wrap items-end gap-3">
                    <DateInput v-model="from" label="From" :error="errors.from" />
                    <DateInput v-model="to" label="To" :error="errors.to" />
                    <Select v-if="tab === 'book'" v-model="group" :options="groupOptions" label="Group" :placeholder="null" class="min-w-[180px]" />
                    <Button type="button" variant="primary" :loading="tab === 'accounts' ? report.loading.value : loading" @click="preview">Preview</Button>
                    <Button type="button" :loading="downloading" @click="downloadExcel">
                        {{ downloading ? 'Preparing…' : 'Download Excel' }}
                    </Button>
                </div>
            </FullWidthBox>

            <template v-if="tab === 'accounts'">
                <p v-if="report.error.value" class="rounded border border-red-200 bg-red-50 p-4 text-sm text-red-700">{{ report.error.value }}</p>

                <FullWidthBox v-else-if="reportData" title="Purchase Report (per account)" :collapsible="false">
                    <Loader v-if="report.loading.value" />

                    <div v-else class="overflow-x-auto">
                        <p v-if="Number(reportData.difference) !== 0" class="mb-3 rounded border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
                            Outside BSP, this report and the Purchases Book differ by {{ money(reportData.difference) }}: some bills or credit notes have an amount that doesn't match the sum of their lines.
                        </p>
                        <table class="w-full border-collapse border border-gray-300 text-sm">
                            <thead>
                                <tr class="text-left text-xs uppercase text-gray-500">
                                    <th class="border border-gray-300 px-2 py-2" style="width: 140px;">Account Nr</th>
                                    <th class="border border-gray-300 px-2 py-2">Account</th>
                                    <th class="border border-gray-300 px-2 py-2 text-right" style="width: 160px;">Amount</th>
                                </tr>
                            </thead>
                            <tbody>
                                <tr v-for="(row, i) in reportRows" :key="i" class="hover:bg-gray-50">
                                    <td class="border border-gray-300 px-2 py-2 whitespace-nowrap">
                                        <RouterLink v-if="row.account_id" :to="accountHistoryLink(row)" target="_blank" class="hover:text-red-700 hover:underline">{{ row.number || '—' }}</RouterLink>
                                        <template v-else>{{ row.number || '—' }}</template>
                                    </td>
                                    <td class="border border-gray-300 px-2 py-2">
                                        <RouterLink v-if="row.account_id" :to="accountHistoryLink(row)" target="_blank" class="hover:text-red-700 hover:underline" title="Open this account's postings for these dates">{{ row.name }}</RouterLink>
                                        <template v-else>{{ row.name }}</template>
                                    </td>
                                    <td class="border border-gray-300 px-2 py-2 text-right tabular-nums">{{ money(row.amount) }}</td>
                                </tr>
                                <tr v-if="reportRows.length === 0">
                                    <td colspan="3" class="border border-gray-300 px-2 py-4 text-center text-gray-400">No data for this range.</td>
                                </tr>
                                <tr v-if="reportRows.length > 0" class="bg-gray-50 font-semibold">
                                    <td colspan="2" class="border border-gray-300 px-2 py-2 text-right">TOTAL</td>
                                    <td class="border border-gray-300 px-2 py-2 text-right tabular-nums">{{ money(reportData.total) }}</td>
                                </tr>
                                <tr v-if="reportRows.length > 0" class="text-gray-500">
                                    <td colspan="2" class="border border-gray-300 px-2 py-2 text-right italic">Info: BSP bills minus credit notes (included in the accounts above)</td>
                                    <td class="border border-gray-300 px-2 py-2 text-right tabular-nums">{{ money(reportData.bsp_documents) }}</td>
                                </tr>
                                <tr v-if="reportRows.length > 0" class="text-gray-500">
                                    <td colspan="2" class="border border-gray-300 px-2 py-2 text-right italic">Info: BSP weekly payments (as in the Purchases Book, not in the total)</td>
                                    <td class="border border-gray-300 px-2 py-2 text-right tabular-nums">{{ money(reportData.bsp_payments) }}</td>
                                </tr>
                                <tr v-if="reportRows.length > 0" class="text-gray-500">
                                    <td colspan="2" class="border border-gray-300 px-2 py-2 text-right italic">Info: Purchases Book total</td>
                                    <td class="border border-gray-300 px-2 py-2 text-right tabular-nums">{{ money(reportData.book_total) }}</td>
                                </tr>
                            </tbody>
                        </table>
                    </div>
                </FullWidthBox>

                <FullWidthBox v-if="reportData?.reconciliation && ! report.loading.value" title="Differences" :collapsible="false">
                    <div class="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
                        <table class="h-fit w-full self-start border-collapse border border-gray-300 text-sm">
                            <tbody>
                                <tr v-for="line in reconciliationLines" :key="line.label" :class="line.strong ? 'bg-gray-50 font-semibold' : ''">
                                    <td class="border border-gray-300 px-2 py-2">{{ line.label }}</td>
                                    <td class="border border-gray-300 px-2 py-2 text-right tabular-nums" style="width: 160px;"
                                        :class="line.diff && Number(line.value) !== 0 ? 'text-red-700' : ''">{{ money(line.value) }}</td>
                                </tr>
                            </tbody>
                        </table>

                        <div class="overflow-x-auto">
                            <table class="w-full border-collapse border border-gray-300 text-sm">
                                <thead>
                                    <tr class="text-left text-xs uppercase text-gray-500">
                                        <th class="border border-gray-300 px-2 py-2">BSP week</th>
                                        <th class="border border-gray-300 px-2 py-2">Billing</th>
                                        <th class="border border-gray-300 px-2 py-2 text-right">By lines</th>
                                        <th class="border border-gray-300 px-2 py-2 text-right">By payment</th>
                                        <th class="border border-gray-300 px-2 py-2 text-right">Difference</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    <tr v-for="week in reportData.bsp_weeks" :key="week.period_code" class="hover:bg-gray-50">
                                        <td class="border border-gray-300 px-2 py-2 whitespace-nowrap">{{ week.period_code }}</td>
                                        <td class="border border-gray-300 px-2 py-2 whitespace-nowrap">{{ week.billing_from }} – {{ week.billing_to }}</td>
                                        <td class="border border-gray-300 px-2 py-2 text-right tabular-nums">{{ money(week.lines) }}</td>
                                        <td class="border border-gray-300 px-2 py-2 text-right tabular-nums">
                                            <span v-if="week.payment !== null" :title="week.payment_gen_id">{{ money(week.payment) }}</span>
                                            <span v-else class="text-gray-400">no payment</span>
                                        </td>
                                        <td class="border border-gray-300 px-2 py-2 text-right tabular-nums" :class="Number(week.difference) !== 0 ? 'text-red-700' : ''">{{ money(week.difference) }}</td>
                                    </tr>
                                    <tr v-if="! reportData.bsp_weeks?.length">
                                        <td colspan="5" class="border border-gray-300 px-2 py-4 text-center text-gray-400">No BSP weeks in this range.</td>
                                    </tr>
                                </tbody>
                            </table>
                            <p class="mt-2 text-xs text-gray-500">A week's "by lines" counts its whole billing period, which can start before the selected From date.</p>
                        </div>
                    </div>
                </FullWidthBox>
            </template>

            <p v-else-if="error" class="rounded border border-red-200 bg-red-50 p-4 text-sm text-red-700">{{ error }}</p>

            <FullWidthBox v-else-if="data" title="Results" :collapsible="false">
                <Loader v-if="loading" />

                <div v-else class="overflow-x-auto">
                    <table class="w-full border-collapse border border-gray-300 text-sm">
                        <thead>
                            <tr class="text-left text-xs uppercase text-gray-500">
                                <th class="border border-gray-300 px-2 py-2" style="width: 100px;">Date</th>
                                <th class="border border-gray-300 px-2 py-2" style="width: 130px;">ID</th>
                                <th class="border border-gray-300 px-2 py-2">Supplier</th>
                                <th class="border border-gray-300 px-2 py-2" style="width: 140px;">Unique Nr</th>
                                <th class="border border-gray-300 px-2 py-2" style="width: 140px;">VAT Nr</th>
                                <th class="border border-gray-300 px-2 py-2 text-right" style="width: 120px;">Price</th>
                            </tr>
                        </thead>
                        <tbody>
                            <tr v-for="(row, i) in items" :key="i" class="hover:bg-gray-50">
                                <td class="border border-gray-300 px-2 py-2 whitespace-nowrap">{{ row.date }}</td>
                                <td class="border border-gray-300 px-2 py-2 font-medium whitespace-nowrap">{{ row.reference }}</td>
                                <td class="border border-gray-300 px-2 py-2">{{ row.customer }}</td>
                                <td class="border border-gray-300 px-2 py-2">{{ row.unique_nr || '—' }}</td>
                                <td class="border border-gray-300 px-2 py-2">{{ row.vat_nr || '—' }}</td>
                                <td class="border border-gray-300 px-2 py-2 text-right tabular-nums">{{ money(row.price) }}</td>
                            </tr>
                            <tr v-if="items.length === 0">
                                <td colspan="6" class="border border-gray-300 px-2 py-4 text-center text-gray-400">No data for this range.</td>
                            </tr>
                            <tr v-if="items.length > 0" class="bg-gray-50 font-semibold">
                                <td colspan="5" class="border border-gray-300 px-2 py-2 text-right">TOTAL</td>
                                <td class="border border-gray-300 px-2 py-2 text-right tabular-nums">{{ money(total) }}</td>
                            </tr>
                        </tbody>
                    </table>
                </div>
            </FullWidthBox>
        </div>
    </AppLayout>
</template>
