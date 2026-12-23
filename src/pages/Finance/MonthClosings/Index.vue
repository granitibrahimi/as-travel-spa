<script setup>
import { computed, onMounted, ref } from 'vue';
import api from '../../../helpers/api.js';
import { downloadFile } from '../../../helpers/download.js';
import { money } from '../../../helpers/money.js';
import { castResource } from '../../../types/responses.js';
import { useAuthStore } from '../../../stores/auth.js';
import { useNotificationsStore } from '../../../stores/notifications.js';
import AppLayout from '../../../layouts/AppLayout.vue';
import FullWidthBox from '../../../components/FullWidthBox.vue';
import Button from '../../../components/Button.vue';
import ConfirmDialog from '../../../components/ConfirmDialog.vue';
import Loader from '../../../components/Loader.vue';

// GET  /finance/month-closings → { locked_through, months: [{ year, month, label, starts_at, ends_at,
//        status: { id, name }, locked, closed_at, closed_by, reopened_at, reopened_by, has_books,
//        sales_count, sales_total, purchases_count, purchases_total, can_close, can_reopen }] }
// POST /finance/month-closings/:year/:month/close  — locks the month's invoices, bills and credit notes
//                                                    and freezes its Sales Book + Purchases Book
// POST /finance/month-closings/:year/:month/reopen — last closed month only; drops the frozen books
// GET  /finance/month-closings/:year/:month/{sales|purchases}-book/excel?group=0|1 — frozen book
// Status ids: 0 open, 1 closed.
const STATUS = { OPEN: 0, CLOSED: 1 };

const auth = useAuthStore();
const notifications = useNotificationsStore();

const months = ref(null);
const lockedThrough = ref(null);
const loading = ref(false);
const error = ref(null);
const pending = ref(null); // { month, action: 'close' | 'reopen' }
const processing = ref(false);
const downloading = ref(null); // "2026-11-sales-0"

async function fetchMonths({ quiet = false } = {}) {
    if (! quiet) {
        loading.value = true;
    }

    try {
        const { data } = await api.get('/finance/month-closings');
        const resource = castResource(data);
        months.value = resource.months;
        lockedThrough.value = resource.locked_through;
        error.value = null;
    } catch {
        error.value = 'Could not load the months right now.';
    } finally {
        loading.value = false;
    }
}

async function confirmPending() {
    if (processing.value || ! pending.value) {
        return;
    }

    const { month, action } = pending.value;
    processing.value = true;

    try {
        await api.post(`/finance/month-closings/${month.year}/${month.month}/${action}`);
        notifications.push({
            type: 'success',
            message: action === 'close'
                ? `${month.label} closed — Sales Book and Purchases Book stored.`
                : `${month.label} reopened.`,
        });
        pending.value = null;
        await fetchMonths({ quiet: true });
    } catch (e) {
        notifications.push({
            type: 'error',
            message: e.response?.data?.errors?.month?.[0] ?? e.response?.data?.message ?? `Could not ${action} ${month.label}.`,
        });
    } finally {
        processing.value = false;
    }
}

async function downloadBook(month, book, group) {
    const key = `${month.year}-${month.month}-${book}-${group ? 1 : 0}`;

    if (downloading.value) {
        return;
    }

    downloading.value = key;

    try {
        await downloadFile(`/finance/month-closings/${month.year}/${month.month}/${book}-book/excel`, {
            fallbackName: `${book}-book-${month.year}-${String(month.month).padStart(2, '0')}.xlsx`,
            config: { params: { group: group ? 1 : 0 } },
        });
    } catch (e) {
        notifications.push({
            type: 'error',
            message: e.response?.data?.errors?.month?.[0] ?? e.response?.data?.message ?? 'Could not download the book.',
        });
    } finally {
        downloading.value = null;
    }
}

// "01.11.2026 00:00:00" → "01.11.2026"
function dateOnly(dateTime) {
    return String(dateTime ?? '').split(' ')[0];
}

function statusClass(status) {
    return status.id === STATUS.CLOSED ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-600';
}

const dialog = computed(() => {
    if (! pending.value) {
        return { title: '', message: '' };
    }

    const { month, action } = pending.value;

    return action === 'close'
        ? {
            title: `Close ${month.label}?`,
            message: `No customer invoice, customer credit note, supplier bill or supplier credit note dated on or before ${dateOnly(month.ends_at)} can be added, changed or deleted once it is closed. Payments can still be linked to them. The Sales Book and Purchases Book of ${month.label} are stored as they stand now.`,
            confirmLabel: 'Yes, close it',
            variant: 'primary',
        }
        : {
            title: `Reopen ${month.label}?`,
            message: `Its stored Sales Book and Purchases Book are deleted and its documents can be changed again until it is closed again.`,
            confirmLabel: 'Yes, reopen it',
            variant: 'danger',
        };
});

onMounted(() => fetchMonths());
</script>

<template>
    <AppLayout title="Month closings">
        <FullWidthBox title="Month closings" :collapsible="false">
            <p class="mb-2 text-sm text-gray-500">
                Closing a month locks its invoices, bills and credit notes (customer and supplier) and every one before it, and stores its Sales Book and Purchases Book. Months close in order; only the last closed month can be reopened.
            </p>
            <p v-if="lockedThrough" class="mb-4 text-sm font-medium text-gray-700">🔒 Documents are locked through {{ lockedThrough }}.</p>

            <p v-if="error" class="rounded border border-red-200 bg-red-50 p-4 text-sm text-red-700">{{ error }}</p>

            <div v-else class="overflow-x-auto">
                <table class="w-full border-collapse border border-gray-300 text-sm">
                    <thead>
                        <tr class="text-left text-xs uppercase text-gray-500">
                            <th class="border border-gray-300 px-2 py-2" style="width: 90px;">Month</th>
                            <th class="border border-gray-300 px-2 py-2" style="width: 110px;">Status</th>
                            <th class="border border-gray-300 px-2 py-2" style="width: 200px;">Closed</th>
                            <th class="border border-gray-300 px-2 py-2 text-right" style="width: 170px;">Sales Book</th>
                            <th class="border border-gray-300 px-2 py-2 text-right" style="width: 170px;">Purchases Book</th>
                            <th class="border border-gray-300 px-2 py-2 text-center">Actions</th>
                        </tr>
                    </thead>
                    <tbody>
                        <tr v-if="loading || ! months">
                            <td colspan="6" class="border border-gray-300 px-2 py-2"><Loader /></td>
                        </tr>
                        <tr v-for="month in (loading ? [] : months ?? [])" :key="`${month.year}-${month.month}`" class="hover:bg-gray-50">
                            <td class="border border-gray-300 px-2 py-2 font-semibold">{{ month.label }}</td>
                            <td class="border border-gray-300 px-2 py-2">
                                <span class="rounded-full px-2.5 py-0.5 text-xs font-semibold" :class="statusClass(month.status)">{{ month.status.name }}</span>
                                <span v-if="month.locked && month.status.id === STATUS.OPEN" class="ml-1 text-xs text-gray-500" title="Locked by a later closed month">🔒</span>
                            </td>
                            <td class="border border-gray-300 px-2 py-2 text-gray-600">
                                <template v-if="month.closed_at">
                                    {{ month.closed_at }}<span v-if="month.closed_by"> · {{ month.closed_by.name }}</span>
                                </template>
                                <span v-else-if="month.reopened_at" class="text-xs text-gray-500">Reopened {{ month.reopened_at }}<span v-if="month.reopened_by"> · {{ month.reopened_by.name }}</span></span>
                                <span v-else>—</span>
                            </td>
                            <td class="border border-gray-300 px-2 py-2 text-right tabular-nums">
                                <template v-if="month.has_books">
                                    {{ money(month.sales_total) }}
                                    <span class="block text-xs text-gray-500">{{ month.sales_count }} rows</span>
                                </template>
                                <span v-else>—</span>
                            </td>
                            <td class="border border-gray-300 px-2 py-2 text-right tabular-nums">
                                <template v-if="month.has_books">
                                    {{ money(month.purchases_total) }}
                                    <span class="block text-xs text-gray-500">{{ month.purchases_count }} rows</span>
                                </template>
                                <span v-else>—</span>
                            </td>
                            <td class="border border-gray-300 px-2 py-2">
                                <div class="flex flex-wrap items-center justify-center gap-2">
                                    <template v-if="month.has_books">
                                        <Button type="button" size="sm" :loading="downloading === `${month.year}-${month.month}-sales-0`" @click="downloadBook(month, 'sales', false)">Sales Book</Button>
                                        <Button type="button" size="sm" :loading="downloading === `${month.year}-${month.month}-sales-1`" @click="downloadBook(month, 'sales', true)">Sales (grouped)</Button>
                                        <Button type="button" size="sm" :loading="downloading === `${month.year}-${month.month}-purchases-0`" @click="downloadBook(month, 'purchases', false)">Purchases Book</Button>
                                        <Button type="button" size="sm" :loading="downloading === `${month.year}-${month.month}-purchases-1`" @click="downloadBook(month, 'purchases', true)">Purchases (monthly sum)</Button>
                                    </template>
                                    <Button
                                        v-if="month.can_close && auth.can('monthClosings.close')"
                                        type="button"
                                        variant="primary"
                                        size="sm"
                                        @click="pending = { month, action: 'close' }"
                                    >Close month</Button>
                                    <Button
                                        v-if="month.can_reopen && auth.can('monthClosings.reopen')"
                                        type="button"
                                        variant="danger"
                                        size="sm"
                                        @click="pending = { month, action: 'reopen' }"
                                    >Reopen</Button>
                                </div>
                            </td>
                        </tr>
                    </tbody>
                </table>
            </div>
        </FullWidthBox>

        <ConfirmDialog
            :show="Boolean(pending)"
            :title="dialog.title"
            :message="dialog.message"
            :confirm-label="dialog.confirmLabel"
            :confirm-variant="dialog.variant"
            :processing="processing"
            @confirm="confirmPending"
            @cancel="pending = null"
        />
    </AppLayout>
</template>
