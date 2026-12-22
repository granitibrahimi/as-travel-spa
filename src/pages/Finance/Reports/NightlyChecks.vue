<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { RouterLink, useRoute, useRouter } from 'vue-router';
import api from '../../../helpers/api.js';
import { money } from '../../../helpers/money.js';
import { routeUrl } from '../../../helpers/route.js';
import { castMutation, castPaginated, castResource } from '../../../types/responses.js';
import { useAuthStore } from '../../../stores/auth.js';
import { useNotificationsStore } from '../../../stores/notifications.js';
import AppLayout from '../../../layouts/AppLayout.vue';
import FullWidthBox from '../../../components/FullWidthBox.vue';
import Button from '../../../components/Button.vue';
import Loader from '../../../components/Loader.vue';

// Nightly accounting checks (finance:nightly-checks runs them at 02:00).
// GET  /finance/reports/nightly-checks        → runs, newest first (paginated)
// GET  /finance/reports/nightly-checks/:id    → one run: { id, status, started_at, finished_at, *_count,
//      checks: [{ key, title, group, level: { id, name }, description, fix_hint, status: { id, name } | null,
//      value, count, message, samples: [{ type, id, label, amount, note }], rows: [{…}],
//      previous_value, previous_count, first_failed_at, history: [{ run_id, date, status }] }] }
// POST /finance/reports/nightly-checks        → queues a run of every check ("Run now")
// Check status ids: 1 OK, 2 Warning, 3 Error, 4 Failed to run. Run status ids: 0 queued, 1 running, 2 finished, 3 failed.
const STATUS = { OK: 1, WARNING: 2, ERROR: 3, FAILED: 4 };
const RUN = { QUEUED: 0, RUNNING: 1, FINISHED: 2, FAILED: 3 };

// Sample type (from the API) → the page that shows that document.
const SAMPLE_ROUTES = {
    customer_invoice: ['customerInvoices.show', 'Invoice'],
    customer_credit_note: ['customerCreditNotes.show', 'Credit note'],
    customer_payment: ['customerPayments.show', 'Customer payment'],
    customer_refund: ['customerRefunds.show', 'Customer refund'],
    customer_gift_card: ['customerGiftCards.show', 'Customer gift card'],
    customer_reconciliation: ['customerReconciliations.show', 'Customer reconciliation'],
    supplier_bill: ['supplierBills.show', 'Bill'],
    supplier_credit_note: ['supplierCreditNotes.show', 'Supplier credit note'],
    supplier_payment: ['supplierPayments.show', 'Supplier payment'],
    supplier_refund: ['supplierRefunds.show', 'Supplier refund'],
    supplier_gift_card: ['supplierGiftCards.show', 'Supplier gift card'],
    supplier_deposit: ['supplierDeposits.show', 'Supplier deposit'],
    supplier_reconciliation: ['supplierReconciliations.show', 'Supplier reconciliation'],
    journal: ['journals.show', 'Journal'],
    expense: ['expenses.show', 'Expense'],
    account_transfer: ['accountTransfers.show', 'Account transfer'],
    bank_deposit: ['bankDeposits.show', 'Bank deposit'],
    account: ['accounts.history', 'Account'],
};

// Breakdown columns that hold counts or years, not money.
const PLAIN_NUMBER_KEYS = ['year', 'postings', 'documents', 'reconciliations', 'payment_links', 'changed_documents'];

const auth = useAuthStore();
const notifications = useNotificationsStore();
const route = useRoute();
const router = useRouter();

const runs = ref([]);
const run = ref(null);
const loading = ref(false);
const error = ref(null);
const starting = ref(false);
const onlyProblems = ref(false);
const expanded = ref(new Set());
let pollTimer = null;

const selectedRunId = computed(() => (route.query.run ? Number(route.query.run) : null));
const isRunning = computed(() => [RUN.QUEUED, RUN.RUNNING].includes(run.value?.status?.id));

const groups = computed(() => {
    const out = [];

    for (const check of run.value?.checks ?? []) {
        if (onlyProblems.value && (check.status === null || check.status.id === STATUS.OK)) {
            continue;
        }

        let group = out.find((entry) => entry.name === check.group);

        if (! group) {
            group = { name: check.group, checks: [] };
            out.push(group);
        }

        group.checks.push(check);
    }

    return out;
});

async function loadRuns() {
    const { data } = await api.get('/finance/reports/nightly-checks');
    runs.value = castPaginated(data).data;
}

async function loadRun(id, { quiet = false } = {}) {
    if (! quiet) {
        loading.value = true;
    }

    try {
        const { data } = await api.get(`/finance/reports/nightly-checks/${id}`);
        run.value = castResource(data);
        error.value = null;
    } catch {
        error.value = 'Could not load the checks right now.';
    } finally {
        loading.value = false;
        schedulePoll();
    }
}

async function load() {
    loading.value = true;
    error.value = null;

    try {
        await loadRuns();
    } catch {
        error.value = 'Could not load the checks right now.';
        loading.value = false;

        return;
    }

    const id = selectedRunId.value ?? runs.value[0]?.id;

    if (! id) {
        run.value = null;
        loading.value = false;

        return;
    }

    await loadRun(id);
}

// While a run is queued or running, refresh every few seconds until it finishes.
function schedulePoll() {
    clearTimeout(pollTimer);

    if (isRunning.value) {
        pollTimer = setTimeout(async () => {
            await loadRun(run.value.id, { quiet: true });

            if (! isRunning.value) {
                await loadRuns();
            }
        }, 5000);
    }
}

function selectRun(id) {
    router.replace({ query: { ...route.query, run: id === runs.value[0]?.id ? undefined : id } });
}

async function runNow() {
    starting.value = true;

    try {
        const { data } = await api.post('/finance/reports/nightly-checks');
        const { id } = castMutation(data);
        notifications.push({ type: 'success', message: 'The checks are running. This page refreshes when they finish.' });
        await loadRuns();
        router.replace({ query: { ...route.query, run: undefined } });
        await loadRun(id);
    } catch (e) {
        notifications.push({ type: 'error', message: e.response?.data?.message ?? 'Could not start the checks.' });
    } finally {
        starting.value = false;
    }
}

function toggle(key) {
    const next = new Set(expanded.value);
    next.has(key) ? next.delete(key) : next.add(key);
    expanded.value = next;
}

function statusClass(status) {
    return {
        [STATUS.OK]: 'bg-green-100 text-green-700',
        [STATUS.WARNING]: 'bg-amber-100 text-amber-800',
        [STATUS.ERROR]: 'bg-red-100 text-red-700',
        [STATUS.FAILED]: 'bg-gray-700 text-white',
    }[status?.id] ?? 'bg-gray-100 text-gray-500';
}

function dotClass(status) {
    return {
        [STATUS.OK]: 'bg-green-500',
        [STATUS.WARNING]: 'bg-amber-400',
        [STATUS.ERROR]: 'bg-red-600',
        [STATUS.FAILED]: 'bg-gray-700',
    }[status] ?? 'bg-gray-200';
}

function dotTitle(entry) {
    const name = { [STATUS.OK]: 'OK', [STATUS.WARNING]: 'Warning', [STATUS.ERROR]: 'Error', [STATUS.FAILED]: 'Failed to run' }[entry.status] ?? 'Not run';

    return `${entry.date}: ${name}`;
}

function runLabel(entry) {
    if ([RUN.QUEUED, RUN.RUNNING].includes(entry.status.id)) {
        return `${entry.created_at} (${entry.status.name.toLowerCase()})`;
    }

    if (entry.status.id === RUN.FAILED) {
        return `${entry.started_at ?? entry.created_at} (failed)`;
    }

    return `${entry.started_at}: ${entry.error_count + entry.failed_count} errors, ${entry.warning_count} warnings`;
}

// Tonight's figure: the money value and/or how many items were found.
function figure(check) {
    if (check.status === null) {
        return '';
    }

    const parts = [];

    if (check.count) {
        parts.push(`${check.count} found`);
    }

    if (check.value !== null && check.value !== undefined && (check.count || Math.abs(check.value) >= 0.005 || check.level.id === 3)) {
        parts.push(money(check.value));
    }

    return parts.join(' · ') || '0';
}

function change(check) {
    if (check.value === null || check.previous_value === null || check.value === undefined || check.previous_value === undefined) {
        if (check.count !== null && check.previous_count !== null && check.previous_count !== undefined && check.count !== check.previous_count) {
            const delta = check.count - check.previous_count;

            return `${delta > 0 ? '+' : ''}${delta} found`;
        }

        return '';
    }

    const delta = Math.round((check.value - check.previous_value) * 100) / 100;

    return delta === 0 ? '' : `${delta > 0 ? '+' : ''}${money(delta)}`;
}

function sampleLink(sample) {
    const target = SAMPLE_ROUTES[sample.type];

    return target && sample.id ? routeUrl(target[0], sample.id) : null;
}

function sampleType(sample) {
    return SAMPLE_ROUTES[sample.type]?.[1] ?? sample.type.replaceAll('_', ' ');
}

function rowHeaders(rows) {
    return rows.length ? Object.keys(rows[0]) : [];
}

function headerLabel(key) {
    const label = key.replaceAll('_', ' ');

    return label.charAt(0).toUpperCase() + label.slice(1);
}

function cell(key, value) {
    if (typeof value === 'number' && ! PLAIN_NUMBER_KEYS.includes(key)) {
        return money(value);
    }

    return value ?? '';
}

watch(selectedRunId, (id, before) => {
    if (id !== before && runs.value.length) {
        loadRun(id ?? runs.value[0].id);
    }
});

load();
onBeforeUnmount(() => clearTimeout(pollTimer));
</script>

<template>
    <AppLayout title="Nightly checks" fluid>
        <FullWidthBox title="Nightly checks" :collapsible="false">
            <template #actions>
                <select
                    v-if="runs.length > 1"
                    :value="run?.id"
                    class="rounded border border-gray-300 px-2 py-1.5 text-sm"
                    @change="selectRun(Number($event.target.value))"
                >
                    <option v-for="entry in runs" :key="entry.id" :value="entry.id">{{ runLabel(entry) }}</option>
                </select>
                <Button v-if="auth.can('financeChecks.create')" variant="primary" :loading="starting || isRunning" @click="runNow">
                    {{ isRunning ? 'Running…' : 'Run now' }}
                </Button>
            </template>

            <p class="mb-4 text-sm text-gray-500">
                The accounting numbers are checked every night at 02:00. Red must be fixed: the books, the ledger and the reports disagree.
                Amber is worth a look. Click a check to see the documents behind it.
            </p>

            <p v-if="error" class="rounded border border-red-200 bg-red-50 p-4 text-sm text-red-700">{{ error }}</p>

            <Loader v-else-if="loading" message="Loading the checks" />

            <p v-else-if="! run" class="rounded border border-gray-200 bg-gray-50 p-4 text-sm text-gray-600">
                The checks have not run yet. They run tonight at 02:00<span v-if="auth.can('financeChecks.create')">, or click Run now</span>.
            </p>

            <template v-else>
                <div v-if="isRunning" class="mb-4 rounded border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
                    The checks are {{ run.status.name.toLowerCase() }}. This page refreshes when they finish.
                </div>
                <div v-else-if="run.status.id === RUN.FAILED" class="mb-4 rounded border border-red-200 bg-red-50 p-3 text-sm text-red-700">
                    This run did not finish<span v-if="run.error">: {{ run.error }}</span>
                </div>

                <div class="mb-4 flex flex-wrap items-center gap-3 text-sm">
                    <span class="text-gray-600">
                        Run of {{ run.started_at ?? run.created_at }}<span v-if="run.created_by"> by {{ run.created_by }}</span>
                    </span>
                    <span class="rounded-full bg-red-100 px-3 py-1 font-medium text-red-700">{{ run.error_count }} errors</span>
                    <span class="rounded-full bg-amber-100 px-3 py-1 font-medium text-amber-800">{{ run.warning_count }} warnings</span>
                    <span class="rounded-full bg-green-100 px-3 py-1 font-medium text-green-700">{{ run.ok_count }} OK</span>
                    <span v-if="run.failed_count" class="rounded-full bg-gray-700 px-3 py-1 font-medium text-white">{{ run.failed_count }} failed to run</span>
                    <label class="ml-auto flex items-center gap-2 text-gray-600">
                        <input v-model="onlyProblems" type="checkbox" class="rounded border-gray-300 text-red-600 focus:ring-red-500">
                        Only problems
                    </label>
                </div>

                <p v-if="groups.length === 0" class="rounded border border-green-200 bg-green-50 p-4 text-sm text-green-700">
                    Every check is OK.
                </p>

                <div class="space-y-6">
                    <div v-for="group in groups" :key="group.name">
                        <h3 class="mb-2 text-sm font-semibold uppercase text-gray-500">{{ group.name }}</h3>
                        <div class="overflow-x-auto">
                            <table class="w-full border-collapse border border-gray-300 text-sm">
                                <thead>
                                    <tr class="text-left text-xs uppercase text-gray-500">
                                        <th class="border border-gray-300 px-2 py-2" style="width: 110px;">Status</th>
                                        <th class="border border-gray-300 px-2 py-2">Check</th>
                                        <th class="border border-gray-300 px-2 py-2 text-right" style="width: 190px;">This run</th>
                                        <th class="border border-gray-300 px-2 py-2 text-right" style="width: 140px;">Since last run</th>
                                        <th class="border border-gray-300 px-2 py-2" style="width: 140px;">Wrong since</th>
                                        <th class="border border-gray-300 px-2 py-2" style="width: 250px;">Last 30 runs</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    <template v-for="check in group.checks" :key="check.key">
                                        <tr class="cursor-pointer hover:bg-gray-50" @click="toggle(check.key)">
                                            <td class="border border-gray-300 px-2 py-2">
                                                <span class="inline-block whitespace-nowrap rounded px-2 py-0.5 text-xs font-medium" :class="statusClass(check.status)">
                                                    {{ check.status?.name ?? 'Not run' }}
                                                </span>
                                            </td>
                                            <td class="border border-gray-300 px-2 py-2">
                                                <div class="flex items-center gap-1 font-medium">
                                                    <svg class="h-3 w-3 shrink-0 text-gray-400 transition-transform" :class="expanded.has(check.key) ? 'rotate-90' : ''" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24" aria-hidden="true">
                                                        <path stroke-linecap="round" stroke-linejoin="round" d="M9 5l7 7-7 7" />
                                                    </svg>
                                                    {{ check.title }}
                                                    <span class="ml-1 text-xs font-normal text-gray-400">{{ check.level.name }}</span>
                                                </div>
                                                <div v-if="check.message" class="mt-0.5 pl-4 text-xs text-gray-600">{{ check.message }}</div>
                                            </td>
                                            <td class="border border-gray-300 px-2 py-2 text-right tabular-nums">{{ figure(check) }}</td>
                                            <td class="border border-gray-300 px-2 py-2 text-right tabular-nums text-gray-600">{{ change(check) }}</td>
                                            <td class="border border-gray-300 px-2 py-2 text-gray-600">{{ check.first_failed_at ?? '' }}</td>
                                            <td class="border border-gray-300 px-2 py-2">
                                                <div class="flex items-center gap-0.5">
                                                    <button
                                                        v-for="entry in check.history"
                                                        :key="entry.run_id"
                                                        type="button"
                                                        class="h-3 w-3 rounded-full"
                                                        :class="[dotClass(entry.status), entry.run_id === run.id ? 'ring-2 ring-gray-400 ring-offset-1' : '']"
                                                        :title="dotTitle(entry)"
                                                        @click.stop="selectRun(entry.run_id)"
                                                    />
                                                </div>
                                            </td>
                                        </tr>
                                        <tr v-if="expanded.has(check.key)">
                                            <td colspan="6" class="border border-gray-300 bg-gray-50 px-4 py-3">
                                                <p class="text-sm text-gray-700">{{ check.description }}</p>
                                                <p v-if="check.fix_hint" class="mt-2 text-sm text-gray-700">
                                                    Fix: <code class="rounded bg-white px-1.5 py-0.5 text-xs">{{ check.fix_hint }}</code>
                                                </p>

                                                <table v-if="check.rows.length" class="mt-3 border-collapse border border-gray-300 bg-white text-xs">
                                                    <thead>
                                                        <tr class="text-left uppercase text-gray-500">
                                                            <th v-for="key in rowHeaders(check.rows)" :key="key" class="border border-gray-300 px-2 py-1">{{ headerLabel(key) }}</th>
                                                        </tr>
                                                    </thead>
                                                    <tbody>
                                                        <tr v-for="(row, index) in check.rows" :key="index">
                                                            <td
                                                                v-for="key in rowHeaders(check.rows)"
                                                                :key="key"
                                                                class="border border-gray-300 px-2 py-1"
                                                                :class="typeof row[key] === 'number' ? 'text-right tabular-nums' : ''"
                                                            >
                                                                {{ cell(key, row[key]) }}
                                                            </td>
                                                        </tr>
                                                    </tbody>
                                                </table>

                                                <div v-if="check.samples.length" class="mt-3">
                                                    <p class="mb-1 text-xs text-gray-500">
                                                        Documents behind it<span v-if="check.count > check.samples.length"> (first {{ check.samples.length }} of {{ check.count }})</span>:
                                                    </p>
                                                    <table class="w-full border-collapse border border-gray-300 bg-white text-xs">
                                                        <thead>
                                                            <tr class="text-left uppercase text-gray-500">
                                                                <th class="border border-gray-300 px-2 py-1" style="width: 160px;">Type</th>
                                                                <th class="border border-gray-300 px-2 py-1" style="width: 200px;">Document</th>
                                                                <th class="border border-gray-300 px-2 py-1 text-right" style="width: 130px;">Amount</th>
                                                                <th class="border border-gray-300 px-2 py-1">What is wrong</th>
                                                            </tr>
                                                        </thead>
                                                        <tbody>
                                                            <tr v-for="(sample, index) in check.samples" :key="index">
                                                                <td class="border border-gray-300 px-2 py-1">{{ sampleType(sample) }}</td>
                                                                <td class="border border-gray-300 px-2 py-1">
                                                                    <RouterLink v-if="sampleLink(sample)" :to="sampleLink(sample)" target="_blank" class="text-red-700 hover:underline">
                                                                        {{ sample.label ?? `#${sample.id}` }}
                                                                    </RouterLink>
                                                                    <span v-else>{{ sample.label ?? (sample.id ? `#${sample.id}` : '') }}</span>
                                                                </td>
                                                                <td class="border border-gray-300 px-2 py-1 text-right tabular-nums">{{ sample.amount === null ? '' : money(sample.amount) }}</td>
                                                                <td class="border border-gray-300 px-2 py-1 text-gray-700">{{ sample.note }}</td>
                                                            </tr>
                                                        </tbody>
                                                    </table>
                                                </div>

                                                <p v-if="check.duration_ms !== null" class="mt-2 text-xs text-gray-400">Took {{ (check.duration_ms / 1000).toFixed(1) }} s</p>
                                            </td>
                                        </tr>
                                    </template>
                                </tbody>
                            </table>
                        </div>
                    </div>
                </div>
            </template>
        </FullWidthBox>
    </AppLayout>
</template>
