<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { RouterLink, useRoute, useRouter } from 'vue-router';
import { money } from '../../../helpers/money';
import api from '../../../helpers/api';
import { routeUrl } from '../../../helpers/route.js';
import { castPaginated, castResource } from '../../../types/responses.js';
import { useNotificationsStore } from '../../../stores/notifications';
import { usePaymentMethodsRepository } from '../../../repositories/paymentMethods.js';
import AppLayout from '../../../layouts/AppLayout.vue';
import FullWidthBox from '../../../components/FullWidthBox.vue';
import Button from '../../../components/Button.vue';
import Loader from '../../../components/Loader.vue';
import SearchSelect from '../../../components/Form/SearchSelect.vue';

// Upload payments: a bank statement Excel (e.g. ProCredit "PCB PAGESAT") is
// read in the background and each incoming row is matched to an open AQP
// invoice or regular invoice (number in the description, else same amount +
// AI). The preview lets the user check every row, change or pick the invoice
// and untick rows; "Save and reconcile payments" then creates one customer
// payment per checked row and reconciles it in the background.
const route = useRoute();
const router = useRouter();
const notifications = useNotificationsStore();
const paymentMethods = computed(() => usePaymentMethodsRepository().incoming());

const fileInput = ref(null);
const paymentMethodId = ref(null);
const uploading = ref(false);
const upload = ref(null);
const rows = ref([]);
const saving = ref(false);
const recent = ref(null);
const filter = ref('all');
let pollTimer = null;

const uploadId = computed(() => route.params.id ?? null);

function toRow(line) {
    return { ...line, picking: false, search: '', results: [], searching: false };
}

async function load() {
    if (! uploadId.value) {
        upload.value = null;
        rows.value = [];
        const { data } = await api.get('/customers/aqp-payment-uploads');
        recent.value = castPaginated(data);
        return;
    }

    const { data } = await api.get(`/customers/aqp-payment-uploads/${uploadId.value}`);
    const fresh = castResource(data);
    const keepEdits = upload.value?.status === 'ready' && fresh.status === 'ready';
    upload.value = fresh;

    if (! keepEdits) {
        rows.value = fresh.lines.map(toRow);
    }

    clearTimeout(pollTimer);
    if (fresh.status === 'processing' || fresh.status === 'saving') {
        pollTimer = setTimeout(load, 3000);
    }
}

onMounted(load);
onBeforeUnmount(() => clearTimeout(pollTimer));
watch(uploadId, () => {
    upload.value = null;
    load();
});

async function onFile(event) {
    const file = event.target.files?.[0];
    event.target.value = '';

    if (! file) {
        return;
    }
    if (! paymentMethodId.value) {
        notifications.push({ type: 'error', message: 'Choose the bank account the payments came into first.' });
        return;
    }

    uploading.value = true;

    try {
        const body = new FormData();
        body.append('file', file);
        body.append('payment_method_id', paymentMethodId.value);
        const { data } = await api.post('/customers/aqp-payment-uploads', body);
        router.push(routeUrl('aqpPayments.show', data.data.id));
    } catch (error) {
        const errors = error.response?.data?.errors ?? {};
        notifications.push({ type: 'error', message: Object.values(errors)[0]?.[0] ?? 'Could not upload the Excel.' });
    } finally {
        uploading.value = false;
    }
}

async function remove(item) {
    if (! window.confirm(`Delete the upload "${item.original_name}"? Nothing was saved from it.`)) {
        return;
    }
    await api.delete(`/customers/aqp-payment-uploads/${item.id}`);
    load();
}

// Hand-picking an invoice: search open AQP invoices / invoices by number or amount.
async function searchTargets(row) {
    row.searching = true;
    try {
        const term = row.search.trim();
        const params = term === '' ? { amount: row.amount } : { search: term };
        const { data } = await api.get('/customers/aqp-payment-uploads/targets', { params });
        row.results = castResource(data);
    } finally {
        row.searching = false;
    }
}

function openPicker(row) {
    row.picking = true;
    row.search = '';
    row.results = row.candidates ?? [];
    if (row.results.length === 0) {
        searchTargets(row);
    }
}

function pick(row, target) {
    row.match = { type: target.type, id: target.id, method: 'manual', reason: null };
    row.target = target;
    row.status = 'ready';
    row.include = target.open > 0;
    row.picking = false;
}

function unmatch(row) {
    row.match = null;
    row.target = null;
    row.include = false;
    row.status = 'unmatched';
}

const editable = computed(() => upload.value?.status === 'ready');
const selected = computed(() => rows.value.filter((row) => row.include && row.match));
const selectedTotal = computed(() => selected.value.reduce((sum, row) => sum + Number(row.amount), 0));
const counts = computed(() => ({
    all: rows.value.length,
    number: rows.value.filter((r) => r.match?.method === 'number').length,
    check: rows.value.filter((r) => r.match && r.match.method !== 'number').length,
    unmatched: rows.value.filter((r) => r.status === 'unmatched').length,
    duplicate: rows.value.filter((r) => r.status === 'duplicate').length,
    failed: rows.value.filter((r) => r.result?.error).length,
}));
const visibleRows = computed(() => rows.value.filter((row) => ({
    all: true,
    number: row.match?.method === 'number',
    check: row.match && row.match.method !== 'number',
    unmatched: row.status === 'unmatched',
    duplicate: row.status === 'duplicate',
    failed: Boolean(row.result?.error),
})[filter.value]));

// Two rows paying the same invoice: shown as a warning.
const sharedTargets = computed(() => {
    const seen = {};
    rows.value.filter((r) => r.match && r.include).forEach((r) => {
        const key = `${r.match.type}:${r.match.id}`;
        seen[key] = (seen[key] ?? 0) + 1;
    });
    return seen;
});

function warnings(row) {
    const list = [];
    const t = row.target;
    if (! t || row.status === 'duplicate') {
        return list;
    }
    if (t.open <= 0) {
        list.push('Already paid');
    } else if (Number(row.amount) - t.open >= 0.01) {
        list.push(`${money(Number(row.amount) - t.open)} more than open; it stays open on the payment`);
    } else if (t.open - Number(row.amount) >= 0.01) {
        list.push(`Partial: ${money(t.open - Number(row.amount))} stays open`);
    }
    if (t.on_aqp_invoice) {
        list.push(`Its travellers are on AQP invoice ${t.on_aqp_invoice}`);
    }
    if ((sharedTargets.value[`${row.match.type}:${row.match.id}`] ?? 0) > 1) {
        list.push('Another row pays the same invoice');
    }
    return list;
}

const methodLabel = { number: 'Number', ai: 'AI', amount: 'Amount', manual: 'Picked' };
const methodClass = {
    number: 'bg-green-100 text-green-800',
    ai: 'bg-amber-100 text-amber-800',
    amount: 'bg-amber-100 text-amber-800',
    manual: 'bg-blue-100 text-blue-800',
};

function targetUrl(target) {
    return target.type === 'aqp' ? routeUrl('aqpInvoices.show', target.id) : routeUrl('customerInvoices.show', target.id);
}

async function save() {
    if (saving.value || selected.value.length === 0) {
        return;
    }
    if (! window.confirm(`Create and reconcile ${selected.value.length} payment(s), ${money(selectedTotal.value)} in total?`)) {
        return;
    }

    saving.value = true;

    try {
        await api.put(`/customers/aqp-payment-uploads/${upload.value.id}`, {
            save: true,
            lines: rows.value.filter((r) => r.status !== 'duplicate').map((r) => ({
                index: r.index,
                include: Boolean(r.include && r.match),
                match: r.match ? { type: r.match.type, id: r.match.id } : null,
            })),
        });
        notifications.push({ type: 'success', message: 'Saving the payments in the background…' });
        await load();
    } catch (error) {
        const errors = error.response?.data?.errors ?? {};
        notifications.push({ type: 'error', message: Object.values(errors)[0]?.[0] ?? 'Could not save.' });
    } finally {
        saving.value = false;
    }
}

const statusLabel = { processing: 'Reading…', ready: 'Waiting for check', failed: 'Failed', saving: 'Saving…', saved: 'Saved' };
const savedCount = computed(() => rows.value.filter((r) => r.result?.payment_id).length);
const pendingSave = computed(() => rows.value.filter((r) => r.include && r.match && ! r.result).length);
</script>

<template>
    <AppLayout title="Upload AQP payments" fluid>
        <FullWidthBox title="Upload AQP payments" :collapsible="false">
            <template #actions>
                <Button v-if="uploadId" size="sm" :href="routeUrl('aqpPayments.list')" @click.prevent="router.push(routeUrl('aqpPayments.list'))">All uploads</Button>
                <Button size="sm" class="ml-2" :href="routeUrl('aqpInvoices.list')" @click.prevent="router.push(routeUrl('aqpInvoices.list'))">AQP invoices</Button>
            </template>

            <!-- Step 1: pick the bank account and the Excel -->
            <template v-if="! uploadId">
                <p class="mb-4 text-sm text-gray-600">
                    Upload the bank's Excel of incoming payments (e.g. ProCredit "PAGESAT"). Each row is matched to an open AQP invoice
                    or invoice: by the invoice number in the comment (dashes, spaces or dots), otherwise by the same open amount, with
                    AI choosing between them. You check everything on the next page; nothing is saved until you click
                    <strong>Save and reconcile payments</strong>.
                </p>
                <div class="flex flex-wrap items-end gap-3">
                    <div style="width: 320px;">
                        <SearchSelect v-model="paymentMethodId" :options="paymentMethods" label="Bank account (payment method) *" placeholder="Select a payment method" />
                    </div>
                    <input ref="fileInput" type="file" accept=".xlsx,.xls,.csv" class="hidden" @change="onFile">
                    <Button variant="primary" :loading="uploading" :disabled="! paymentMethodId" @click="fileInput?.click()">Choose Excel and upload</Button>
                </div>

                <h3 class="mb-2 mt-8 font-semibold">Recent uploads</h3>
                <Loader v-if="! recent" />
                <table v-else class="w-full border-collapse border border-gray-300 text-sm">
                    <thead>
                        <tr class="text-left text-xs uppercase text-gray-500">
                            <th class="border border-gray-300 px-2 py-2">File</th>
                            <th class="border border-gray-300 px-2 py-2">Bank account</th>
                            <th class="border border-gray-300 px-2 py-2" style="width: 140px;">Status</th>
                            <th class="border border-gray-300 px-2 py-2 text-right" style="width: 90px;">Rows</th>
                            <th class="border border-gray-300 px-2 py-2 text-right" style="width: 90px;">Matched</th>
                            <th class="border border-gray-300 px-2 py-2 text-right" style="width: 90px;">Payments</th>
                            <th class="border border-gray-300 px-2 py-2 text-right" style="width: 120px;">Amount</th>
                            <th class="border border-gray-300 px-2 py-2">Uploaded by</th>
                            <th class="border border-gray-300 px-2 py-2 whitespace-nowrap" style="width: 140px;">Uploaded at</th>
                            <th class="border border-gray-300 px-2 py-2" style="width: 40px;"></th>
                        </tr>
                    </thead>
                    <tbody>
                        <tr v-if="recent.data.length === 0">
                            <td colspan="10" class="border border-gray-300 px-2 py-4 text-center text-gray-400">No uploads yet.</td>
                        </tr>
                        <tr v-for="item in recent.data" :key="item.id" class="hover:bg-gray-50">
                            <td class="border border-gray-300 px-2 py-2">
                                <RouterLink :to="routeUrl('aqpPayments.show', item.id)" class="text-red-600 hover:underline">{{ item.original_name }}</RouterLink>
                            </td>
                            <td class="border border-gray-300 px-2 py-2">{{ item.payment_method ?? '—' }}</td>
                            <td class="border border-gray-300 px-2 py-2">{{ statusLabel[item.status] ?? item.status }}</td>
                            <td class="border border-gray-300 px-2 py-2 text-right">{{ item.lines_count }}</td>
                            <td class="border border-gray-300 px-2 py-2 text-right">{{ item.matched_count }}</td>
                            <td class="border border-gray-300 px-2 py-2 text-right">{{ item.payments_count }}</td>
                            <td class="border border-gray-300 px-2 py-2 text-right whitespace-nowrap">{{ money(item.amount) }}</td>
                            <td class="border border-gray-300 px-2 py-2">{{ item.created_by ?? '—' }}</td>
                            <td class="border border-gray-300 px-2 py-2 whitespace-nowrap">{{ item.created_at }}</td>
                            <td class="border border-gray-300 px-2 py-2 text-center">
                                <button v-if="['ready', 'failed', 'processing'].includes(item.status)" type="button" class="text-gray-400 hover:text-red-600" title="Delete upload" @click="remove(item)">✕</button>
                            </td>
                        </tr>
                    </tbody>
                </table>
            </template>

            <!-- Step 2: reading / preview / saving -->
            <template v-else>
                <Loader v-if="! upload" />
                <template v-else>
                    <p class="mb-4 text-sm text-gray-600">
                        <strong>{{ upload.original_name }}</strong> · into <strong>{{ upload.payment_method?.name }}</strong> · uploaded {{ upload.created_at }} by {{ upload.created_by }}
                        <span v-if="upload.saved_at"> · saved {{ upload.saved_at }} by {{ upload.saved_by }}</span>
                    </p>

                    <div v-if="upload.status === 'processing'" class="flex items-center gap-3 rounded border border-blue-200 bg-blue-50 p-4 text-sm text-blue-800">
                        <Loader /> Reading the Excel and matching the payments. The page updates by itself.
                    </div>

                    <div v-else-if="upload.status === 'failed'" class="rounded border border-red-200 bg-red-50 p-4 text-sm text-red-800">
                        The Excel could not be read: {{ upload.error }}
                    </div>

                    <template v-else>
                        <div v-if="upload.status === 'saving'" class="mb-3 flex items-center gap-3 rounded border border-blue-200 bg-blue-50 p-3 text-sm text-blue-800">
                            <Loader /> Creating and reconciling the payments: {{ savedCount }} done, {{ pendingSave }} to go. The page updates by itself.
                        </div>
                        <div v-else-if="upload.status === 'saved'" class="mb-3 rounded border border-green-200 bg-green-50 p-3 text-sm text-green-800">
                            {{ savedCount }} payment(s) created and reconciled.
                            <span v-if="counts.failed" class="text-red-700">{{ counts.failed }} row(s) failed, see below.</span>
                            <span v-if="upload.error" class="text-red-700">{{ upload.error }}</span>
                        </div>

                        <div class="mb-3 flex flex-wrap items-center gap-2 text-sm">
                            <button
                                v-for="(label, key) in { all: 'All', number: 'By number', check: 'To check (AI / amount / picked)', unmatched: 'Not matched', duplicate: 'Already imported', failed: 'Failed' }"
                                :key="key"
                                type="button"
                                class="rounded-full border px-3 py-1"
                                :class="filter === key ? 'border-red-600 bg-red-50 text-red-700' : 'border-gray-300 text-gray-600 hover:bg-gray-50'"
                                @click="filter = key"
                            >
                                {{ label }} ({{ counts[key] }})
                            </button>
                        </div>

                        <div class="overflow-x-auto">
                            <table class="w-full border-collapse border border-gray-300 text-sm">
                                <thead>
                                    <tr class="text-left text-xs uppercase text-gray-500">
                                        <th class="border border-gray-300 px-2 py-2 text-center" style="width: 40px;">Save</th>
                                        <th class="border border-gray-300 px-2 py-2" style="width: 95px;">Date</th>
                                        <th class="border border-gray-300 px-2 py-2" style="width: 105px;">Reference</th>
                                        <th class="border border-gray-300 px-2 py-2 text-right" style="width: 105px;">Amount</th>
                                        <th class="border border-gray-300 px-2 py-2">Bank comment</th>
                                        <th class="border border-gray-300 px-2 py-2" style="min-width: 260px;">Invoice</th>
                                        <th class="border border-gray-300 px-2 py-2 text-right" style="width: 105px;">Open now</th>
                                        <th class="border border-gray-300 px-2 py-2" style="min-width: 180px;">Check / result</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    <tr v-if="visibleRows.length === 0">
                                        <td colspan="8" class="border border-gray-300 px-2 py-4 text-center text-gray-400">No rows.</td>
                                    </tr>
                                    <tr v-for="row in visibleRows" :key="row.index" :class="{ 'bg-gray-50 text-gray-400': ! row.include && ! row.result?.payment_id }">
                                        <td class="border border-gray-300 px-2 py-2 text-center align-top">
                                            <input v-model="row.include" type="checkbox" :disabled="! editable || ! row.match || row.status === 'duplicate'">
                                        </td>
                                        <td class="border border-gray-300 px-2 py-2 align-top whitespace-nowrap">{{ row.date }}</td>
                                        <td class="border border-gray-300 px-2 py-2 align-top whitespace-nowrap">{{ row.transfer_no ?? '—' }}</td>
                                        <td class="border border-gray-300 px-2 py-2 align-top text-right whitespace-nowrap font-medium">{{ money(row.amount) }}</td>
                                        <td class="border border-gray-300 px-2 py-2 align-top text-xs" :title="row.description">{{ row.short_description }}</td>
                                        <td class="border border-gray-300 px-2 py-2 align-top">
                                            <template v-if="row.status === 'duplicate'">
                                                <span class="text-gray-500">Already imported as payment {{ row.duplicate_of }}</span>
                                            </template>
                                            <template v-else>
                                                <div v-if="row.target" class="flex flex-wrap items-center gap-1">
                                                    <span class="rounded px-1.5 py-0.5 text-xs" :class="methodClass[row.match.method]">{{ methodLabel[row.match.method] }}</span>
                                                    <span class="text-xs text-gray-500">{{ row.target.type === 'aqp' ? 'AQP' : 'Invoice' }}</span>
                                                    <RouterLink :to="targetUrl(row.target)" target="_blank" class="font-medium text-red-600 hover:underline">{{ row.target.gen_id }}</RouterLink>
                                                    <span class="text-xs text-gray-500">{{ row.target.on_date }}</span>
                                                </div>
                                                <div v-if="row.target" class="text-xs text-gray-600">{{ row.target.customer }}</div>
                                                <div v-if="row.match?.reason" class="text-xs italic text-gray-500">{{ row.match.reason }}</div>
                                                <div v-if="! row.target" class="text-xs text-gray-500">
                                                    Not matched<span v-if="row.candidates?.length">, {{ row.candidates.length }} open invoice(s) with this amount</span>.
                                                </div>

                                                <div v-if="editable" class="mt-1 text-xs">
                                                    <button type="button" class="text-red-600 hover:underline" @click="row.picking ? (row.picking = false) : openPicker(row)">
                                                        {{ row.target ? 'Change' : 'Pick invoice' }}
                                                    </button>
                                                    <button v-if="row.target" type="button" class="ml-2 text-gray-500 hover:underline" @click="unmatch(row)">Clear</button>
                                                </div>

                                                <div v-if="row.picking" class="mt-2 rounded border border-gray-200 bg-white p-2">
                                                    <form class="flex gap-1" @submit.prevent="searchTargets(row)">
                                                        <input v-model="row.search" type="text" class="w-full rounded border border-gray-300 px-2 py-1 text-xs" placeholder="Invoice nr (empty = same amount)">
                                                        <Button size="sm" type="submit" :loading="row.searching">Find</Button>
                                                    </form>
                                                    <div v-if="row.results.length === 0 && ! row.searching" class="mt-1 text-xs text-gray-400">Nothing open found.</div>
                                                    <button
                                                        v-for="target in row.results"
                                                        :key="`${target.type}-${target.id}`"
                                                        type="button"
                                                        class="mt-1 block w-full rounded px-1 py-0.5 text-left text-xs hover:bg-red-50"
                                                        @click="pick(row, target)"
                                                    >
                                                        <strong>{{ target.gen_id }}</strong> {{ target.type === 'aqp' ? '(AQP)' : '' }} · {{ target.on_date }} · open {{ money(target.open) }}
                                                        <span class="text-gray-500">· {{ target.customer }}</span>
                                                    </button>
                                                </div>
                                            </template>
                                        </td>
                                        <td class="border border-gray-300 px-2 py-2 align-top text-right whitespace-nowrap">{{ row.target ? money(row.target.open) : '—' }}</td>
                                        <td class="border border-gray-300 px-2 py-2 align-top text-xs">
                                            <template v-if="row.result?.payment_id">
                                                <RouterLink :to="routeUrl('customerPayments.show', row.result.payment_id)" target="_blank" class="text-green-700 hover:underline">
                                                    Payment {{ row.result.payment_gen_id }}
                                                </RouterLink>
                                                <div class="text-gray-500">reconciled {{ money(row.result.reconciled) }}</div>
                                            </template>
                                            <span v-else-if="row.result?.error" class="text-red-700">{{ row.result.error }}</span>
                                            <ul v-else class="space-y-0.5 text-amber-700">
                                                <li v-for="warning in warnings(row)" :key="warning">{{ warning }}</li>
                                            </ul>
                                        </td>
                                    </tr>
                                </tbody>
                            </table>
                        </div>

                        <div v-if="editable" class="mt-4 flex flex-wrap items-center justify-end gap-4">
                            <span class="text-sm text-gray-600">
                                {{ selected.length }} row(s) checked · <strong>{{ money(selectedTotal) }}</strong>
                            </span>
                            <Button variant="primary" :loading="saving" :disabled="selected.length === 0" @click="save">Save and reconcile payments</Button>
                        </div>
                    </template>
                </template>
            </template>
        </FullWidthBox>
    </AppLayout>
</template>
