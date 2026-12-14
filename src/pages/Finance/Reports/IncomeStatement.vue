<script setup>
import { computed, onMounted, ref } from 'vue';
import { useRoute } from 'vue-router';
import AppLayout from '../../../layouts/AppLayout.vue';
import FullWidthBox from '../../../components/FullWidthBox.vue';
import Button from '../../../components/Button.vue';
import DateInput from '../../../components/Form/DateInput.vue';
import Loader from '../../../components/Loader.vue';
import { money } from '../../../helpers/money.js';
import { todayApiDate } from '../../../helpers/date.js';
import { useReport } from '../../../composables/useReport.js';
import { downloadFile } from '../../../helpers/download.js';
import { useNotificationsStore } from '../../../stores/notifications.js';

// GET /finance/reports/income-statement?date_from=d.m.Y&date_to=d.m.Y[&compare_from=d.m.Y&compare_to=d.m.Y]
//   { meta: { company, date_from, date_to, compare_from, compare_to, sources: { current, compare }, checks_passed },
//     sheet: { title, subtitle, columns, rows }, checks: { … same table shape } }
// The IS of the Financial Statements (same lines, same logic) for any period.
// Without a compare period the API compares with the same dates a year earlier.
// A period starting on 01.01 reads the year like the Financial Statements do
// (a closed year from its stored trial balance); others come from the ledger.
const { loading, error, errors, data, load } = useReport('/finance/reports/income-statement');
const notifications = useNotificationsStore();

// Dates can come in the URL (e.g. from a breakdown page's "Open the Income Statement").
const route = useRoute();
const dateFrom = ref(route.query.date_from || `01.01.${new Date().getFullYear()}`);
const dateTo = ref(route.query.date_to || todayApiDate());
const compareFrom = ref(route.query.compare_from || '');
const compareTo = ref(route.query.compare_to || '');
const downloading = ref(false);
const showChecks = ref(false);

const sheet = computed(() => data.value?.sheet ?? null);
const failedChecks = computed(() => (data.value?.checks?.rows ?? []).filter((row) => row.cells[2] !== 'OK'));

function filters() {
    return {
        date_from: dateFrom.value || undefined,
        date_to: dateTo.value || undefined,
        compare_from: compareFrom.value || undefined,
        compare_to: compareTo.value || undefined,
    };
}

function preview() {
    load(filters());
}

async function downloadExcel() {
    if (downloading.value) {
        return;
    }

    downloading.value = true;
    errors.value = {};

    try {
        await downloadFile('/finance/reports/income-statement/excel', {
            fallbackName: 'income-statement.xlsx',
            config: { params: filters() },
        });
    } catch (e) {
        if (e.response?.status === 422) {
            errors.value = Object.fromEntries(
                Object.entries(e.response.data.errors ?? {}).map(([field, messages]) => [field, messages[0]]),
            );
            notifications.push({ type: 'error', message: e.response.data.message ?? 'Please fix the errors below.' });
        } else {
            notifications.push({ type: 'error', message: 'Could not export the income statement.' });
        }
    } finally {
        downloading.value = false;
    }
}

function rowClass(kind) {
    return {
        header: 'bg-gray-50 font-semibold italic text-gray-700',
        subtotal: 'font-semibold',
        total: 'bg-gray-50 font-bold',
    }[kind] ?? '';
}

function cell(value, column) {
    if (value === null || value === undefined || value === '') {
        return '';
    }

    return column?.type === 'money' && typeof value === 'number' ? money(value) : value;
}

// Clicking a figure opens, in a new tab, the accounts that make it up.
function breakdownLink(row, index) {
    if (! row.key || typeof row.cells[index] !== 'number' || ! data.value) {
        return null;
    }

    return {
        name: 'financeReports.incomeStatementBreakdown',
        query: {
            line: row.key,
            date_from: data.value.meta.date_from,
            date_to: data.value.meta.date_to,
            compare_from: data.value.meta.compare_from,
            compare_to: data.value.meta.compare_to,
        },
    };
}

function sourceLabel(source) {
    return source === 'stored' ? 'closed year — stored trial balance' : 'live from the ledger';
}

onMounted(preview);
</script>

<template>
    <AppLayout title="Income Statement" fluid>
        <div class="space-y-4">
            <h1 class="text-2xl font-bold">Income Statement</h1>

            <FullWidthBox title="Filters" :collapsible="false">
                <div class="flex flex-wrap items-start gap-4">
                    <DateInput v-model="dateFrom" label="From" :error="errors.date_from" />
                    <DateInput v-model="dateTo" label="To" :error="errors.date_to" />
                    <DateInput v-model="compareFrom" label="Compare from (optional)" :error="errors.compare_from" />
                    <DateInput v-model="compareTo" label="Compare to (optional)" :error="errors.compare_to" />

                    <div class="flex items-end gap-3 self-stretch pt-6">
                        <Button type="button" variant="primary" :loading="loading" @click="preview">Preview</Button>
                        <Button type="button" :loading="downloading" @click="downloadExcel">
                            {{ downloading ? 'Preparing…' : 'Download Excel' }}
                        </Button>
                    </div>
                </div>
                <p class="mt-3 text-xs text-gray-500">
                    Same lines and figures as the Income Statement (IS) of the Financial Statements, for any period.
                    Leave the compare dates empty to compare with the same dates one year earlier.
                    Click an amount to see the accounts behind it.
                </p>
            </FullWidthBox>

            <p v-if="error" class="rounded border border-red-200 bg-red-50 p-4 text-sm text-red-700">{{ error }}</p>

            <FullWidthBox v-else-if="data || loading" :collapsible="false">
                <Loader v-if="loading" />

                <template v-else-if="sheet">
                    <div class="mb-3 flex flex-wrap items-center gap-2 text-sm">
                        <span class="font-medium text-gray-700">{{ data.meta.company }}</span>
                        <span class="rounded-full bg-gray-100 px-2.5 py-0.5 text-xs text-gray-600">{{ data.meta.date_from }} – {{ data.meta.date_to }}: {{ sourceLabel(data.meta.sources.current) }}</span>
                        <span class="rounded-full bg-gray-100 px-2.5 py-0.5 text-xs text-gray-600">{{ data.meta.compare_from }} – {{ data.meta.compare_to }}: {{ sourceLabel(data.meta.sources.compare) }}</span>
                        <button
                            type="button"
                            class="rounded-full px-2.5 py-0.5 text-xs font-semibold"
                            :class="data.meta.checks_passed ? 'bg-green-100 text-green-700' : 'bg-amber-100 text-amber-800'"
                            @click="showChecks = !showChecks"
                        >
                            {{ data.meta.checks_passed ? 'All checks passed' : `${failedChecks.length} check(s) to review` }}
                        </button>
                    </div>

                    <ul v-if="showChecks" class="mb-3 space-y-1 rounded border border-gray-200 bg-gray-50 p-3 text-xs">
                        <li v-for="(row, index) in data.checks.rows" :key="index" class="flex justify-between gap-4">
                            <span>{{ row.cells[0] }}</span>
                            <span :class="row.cells[2] === 'OK' ? 'text-green-700' : 'font-semibold text-amber-700'">{{ row.cells[2] }}</span>
                        </li>
                    </ul>

                    <h2 class="text-lg font-semibold">{{ sheet.title }}</h2>
                    <p v-if="sheet.subtitle" class="mb-3 text-sm italic text-gray-500">{{ sheet.subtitle }}</p>

                    <div class="overflow-x-auto">
                        <table class="w-full border-collapse border border-gray-300 text-sm">
                            <thead>
                                <tr class="text-left text-xs uppercase text-gray-500">
                                    <th
                                        v-for="(column, index) in sheet.columns"
                                        :key="index"
                                        class="border border-gray-300 px-2 py-2"
                                        :class="column.type === 'money' ? 'text-right' : ''"
                                        :style="column.type === 'money' ? 'width: 190px;' : ''"
                                    >{{ column.label }}</th>
                                </tr>
                            </thead>
                            <tbody>
                                <tr v-for="(row, rowIndex) in sheet.rows" :key="rowIndex" :class="rowClass(row.kind)">
                                    <template v-if="row.kind === 'blank'">
                                        <td :colspan="sheet.columns.length" class="border-x border-gray-300 py-1.5"></td>
                                    </template>
                                    <template v-else>
                                        <td
                                            v-for="(column, index) in sheet.columns"
                                            :key="index"
                                            class="border border-gray-300 px-2 py-1.5"
                                            :class="[
                                                column.type === 'money' ? 'text-right tabular-nums' : '',
                                                typeof row.cells[index] === 'number' && row.cells[index] < 0 ? 'text-red-700' : '',
                                            ]"
                                        >
                                            <RouterLink
                                                v-if="breakdownLink(row, index)"
                                                :to="breakdownLink(row, index)"
                                                target="_blank"
                                                class="hover:text-red-700 hover:underline"
                                                title="See the accounts behind this amount"
                                            >{{ cell(row.cells[index], column) }}</RouterLink>
                                            <template v-else>{{ cell(row.cells[index], column) }}</template>
                                        </td>
                                    </template>
                                </tr>
                            </tbody>
                        </table>
                    </div>
                </template>
            </FullWidthBox>
        </div>
    </AppLayout>
</template>
