<script setup>
import { computed, onMounted, ref } from 'vue';
import { RouterLink, useRoute } from 'vue-router';
import api from '../../../helpers/api.js';
import { money } from '../../../helpers/money.js';
import { routeUrl } from '../../../helpers/route.js';
import { todayApiDate } from '../../../helpers/date.js';
import { castResource } from '../../../types/responses.js';
import { downloadLumpSumInvoice } from '../../../helpers/lumpSumInvoices.js';
import { useNotificationsStore } from '../../../stores/notifications';
import AppLayout from '../../../layouts/AppLayout.vue';
import FullWidthBox from '../../../components/FullWidthBox.vue';
import Button from '../../../components/Button.vue';
import DateInput from '../../../components/Form/DateInput.vue';
import Textarea from '../../../components/Form/Textarea.vue';
import Loader from '../../../components/Loader.vue';

// Lump sum invoice ("Faturë përmbledhëse"): tick open invoices of the
// customer, adjust what each line says, optionally explain per invoice what
// happened (printed in the annex), save, then download with or without the
// annex. Nothing is posted; the invoices stay as they are.
const route = useRoute();
const notifications = useNotificationsStore();
const customerId = route.params.customer;

const customer = ref(null);
const invoices = ref(null);
const selected = ref(new Set());
const descriptions = ref({});
const notes = ref({});
const openNotes = ref(new Set());

const onDate = ref(todayApiDate());
const note = ref('');
const errors = ref({});
const saving = ref(false);
const created = ref(null);

onMounted(async () => {
    const [customerResponse, invoicesResponse] = await Promise.all([
        api.get(`/customers/customers/${customerId}`),
        api.get(`/customers/customers/${customerId}/lump-sum-invoices/open-invoices`),
    ]);

    customer.value = customerResponse.data.data;
    invoices.value = castResource(invoicesResponse.data) ?? [];
    descriptions.value = Object.fromEntries(invoices.value.map((invoice) => [invoice.id, invoice.description]));
});

function toggle(id) {
    const next = new Set(selected.value);
    next.has(id) ? next.delete(id) : next.add(id);
    selected.value = next;
}

const allSelected = computed(() => (invoices.value?.length ?? 0) > 0 && selected.value.size === invoices.value.length);

function toggleAll() {
    selected.value = allSelected.value ? new Set() : new Set(invoices.value.map((invoice) => invoice.id));
}

function toggleNote(id) {
    const next = new Set(openNotes.value);
    next.has(id) ? next.delete(id) : next.add(id);
    openNotes.value = next;
}

const selectedInvoices = computed(() => (invoices.value ?? []).filter((invoice) => selected.value.has(invoice.id)));

const totals = computed(() => selectedInvoices.value.reduce((sum, invoice) => ({
    amount: sum.amount + invoice.amount,
    paid: sum.paid + invoice.paid_amount,
    open: sum.open + invoice.open_amount,
}), { amount: 0, paid: 0, open: 0 }));

const allOpen = computed(() => (invoices.value ?? []).reduce((sum, invoice) => sum + invoice.open_amount, 0));

async function save() {
    if (saving.value || selected.value.size === 0) {
        return;
    }

    saving.value = true;
    errors.value = {};

    try {
        const { data } = await api.post(`/customers/customers/${customerId}/lump-sum-invoices`, {
            on_date: onDate.value,
            note: note.value || null,
            items: selectedInvoices.value.map((invoice) => ({
                invoice_id: invoice.id,
                description: descriptions.value[invoice.id] || null,
                note: notes.value[invoice.id] || null,
            })),
        });

        created.value = { id: data.data.id, gen_id: data.message?.match(/Lump sum invoice (\S+)/)?.[1] ?? null, count: selected.value.size, open: totals.value.open };
        notifications.push({ type: 'success', message: data.message ?? 'Lump sum invoice created.' });
    } catch (error) {
        errors.value = error.response?.data?.errors ?? {};
        notifications.push({ type: 'error', message: errors.value.items?.[0] ?? error.response?.data?.message ?? 'Could not save the lump sum invoice.' });
    } finally {
        saving.value = false;
    }
}

async function download(withAnnex) {
    try {
        await downloadLumpSumInvoice(created.value, withAnnex);
    } catch {
        notifications.push({ type: 'error', message: 'Could not download the PDF.' });
    }
}
</script>

<template>
    <AppLayout :title="customer ? `Lump sum invoice: ${customer.full_name}` : 'Lump sum invoice'" fluid>
        <FullWidthBox :title="customer ? `New lump sum invoice: ${customer.full_name}` : 'New lump sum invoice'" :collapsible="false">
            <template #actions>
                <RouterLink :to="routeUrl('customers.show', customerId)" class="rounded border border-gray-300 px-3 py-1 text-sm hover:bg-gray-50">
                    Back to customer
                </RouterLink>
            </template>

            <Loader v-if="! invoices" />

            <div v-else-if="created" class="space-y-4">
                <div class="rounded-lg border border-green-200 bg-green-50 p-4">
                    <p class="text-lg font-semibold">Lump sum invoice {{ created.gen_id ?? '' }} saved</p>
                    <p class="mt-1 text-sm text-gray-600">{{ created.count }} invoice(s), {{ money(created.open) }} left to pay.</p>
                </div>
                <div class="flex flex-wrap gap-2">
                    <Button variant="primary" @click="download(true)">Download with annex</Button>
                    <Button @click="download(false)">Download without annex</Button>
                    <RouterLink :to="routeUrl('customers.show', customerId)" class="inline-flex items-center rounded border border-gray-300 px-3 py-1 text-sm hover:bg-gray-50">
                        Back to customer
                    </RouterLink>
                </div>
            </div>

            <template v-else>
                <p class="mb-4 text-sm text-gray-600">
                    Tick the open invoices to sum up. Each line shows the invoice's total, what's paid and what's left.
                    Use <strong>Explain</strong> to add a note per invoice; it's printed in the annex.
                </p>

                <div class="grid grid-cols-1 gap-3 md:grid-cols-3">
                    <DateInput v-model="onDate" label="Date *" :error="errors.on_date?.[0]" />
                    <div class="md:col-span-2">
                        <Textarea v-model="note" label="Note under the summary (optional)" :rows="2" :error="errors.note?.[0]" />
                    </div>
                </div>

                <div class="mt-4 flex flex-wrap items-center justify-between gap-2">
                    <div class="text-sm text-gray-600">
                        {{ invoices.length }} open invoice(s), {{ money(allOpen) }} open ·
                        <strong>{{ selected.size }} selected</strong>
                    </div>
                    <Button variant="primary" :loading="saving" :disabled="selected.size === 0" @click="save">
                        Save lump sum invoice ({{ selected.size }})
                    </Button>
                </div>

                <div class="mt-2 overflow-x-auto">
                    <table class="w-full border-collapse border border-gray-300 text-sm">
                        <thead>
                            <tr class="text-left text-xs uppercase text-gray-500">
                                <th class="border border-gray-300 px-2 py-2 text-center" style="width: 40px;">
                                    <input type="checkbox" :checked="allSelected" :disabled="! invoices.length" @change="toggleAll">
                                </th>
                                <th class="border border-gray-300 px-2 py-2" style="width: 140px;">Invoice</th>
                                <th class="border border-gray-300 px-2 py-2" style="width: 100px;">Date</th>
                                <th class="border border-gray-300 px-2 py-2">Description (printed)</th>
                                <th class="border border-gray-300 px-2 py-2 text-right" style="width: 110px;">Total</th>
                                <th class="border border-gray-300 px-2 py-2 text-right" style="width: 110px;">Paid</th>
                                <th class="border border-gray-300 px-2 py-2 text-right" style="width: 110px;">Left to pay</th>
                                <th class="border border-gray-300 px-2 py-2 text-center" style="width: 90px;">Annex</th>
                            </tr>
                        </thead>
                        <tbody>
                            <tr v-if="invoices.length === 0">
                                <td colspan="8" class="border border-gray-300 px-2 py-4 text-center text-gray-400">This customer has no open invoices.</td>
                            </tr>
                            <template v-for="invoice in invoices" :key="invoice.id">
                                <tr :class="{ 'bg-red-50': selected.has(invoice.id) }">
                                    <td class="border border-gray-300 px-2 py-2 text-center">
                                        <input type="checkbox" :checked="selected.has(invoice.id)" @change="toggle(invoice.id)">
                                    </td>
                                    <td class="border border-gray-300 px-2 py-2 font-medium">
                                        <a :href="routeUrl('customerInvoices.show', invoice.id)" target="_blank" class="text-red-600 hover:underline">{{ invoice.gen_id }}</a>
                                        <div v-if="invoice.lump_sums.length" class="mt-1 text-xs font-normal text-gray-500" :title="invoice.lump_sums.join(', ')">
                                            On {{ invoice.lump_sums.join(', ') }}
                                        </div>
                                    </td>
                                    <td class="border border-gray-300 px-2 py-2 whitespace-nowrap">{{ invoice.on_date }}</td>
                                    <td class="border border-gray-300 px-1 py-1">
                                        <input
                                            v-model="descriptions[invoice.id]"
                                            type="text"
                                            maxlength="500"
                                            class="w-full rounded border border-gray-200 px-2 py-1 text-sm focus:border-red-400 focus:outline-none"
                                        >
                                    </td>
                                    <td class="border border-gray-300 px-2 py-2 text-right tabular-nums">{{ money(invoice.amount) }}</td>
                                    <td class="border border-gray-300 px-2 py-2 text-right tabular-nums">{{ invoice.paid_amount ? money(invoice.paid_amount) : '–' }}</td>
                                    <td class="border border-gray-300 px-2 py-2 text-right font-semibold tabular-nums">{{ money(invoice.open_amount) }}</td>
                                    <td class="border border-gray-300 px-2 py-2 text-center">
                                        <button type="button" class="text-xs text-red-600 hover:underline" @click="toggleNote(invoice.id)">
                                            {{ notes[invoice.id] ? 'Edit note' : 'Explain' }}
                                        </button>
                                    </td>
                                </tr>
                                <tr v-if="openNotes.has(invoice.id)">
                                    <td class="border border-gray-300"></td>
                                    <td colspan="7" class="border border-gray-300 px-2 py-2">
                                        <Textarea v-model="notes[invoice.id]" :label="`What happened with ${invoice.gen_id} (printed in the annex)`" :rows="2" />
                                    </td>
                                </tr>
                            </template>
                        </tbody>
                        <tfoot v-if="selected.size">
                            <tr class="bg-gray-50 font-semibold">
                                <td colspan="4" class="border border-gray-300 px-2 py-2 text-right">Selected ({{ selected.size }})</td>
                                <td class="border border-gray-300 px-2 py-2 text-right tabular-nums">{{ money(totals.amount) }}</td>
                                <td class="border border-gray-300 px-2 py-2 text-right tabular-nums">{{ money(totals.paid) }}</td>
                                <td class="border border-gray-300 px-2 py-2 text-right tabular-nums">{{ money(totals.open) }}</td>
                                <td class="border border-gray-300"></td>
                            </tr>
                        </tfoot>
                    </table>
                </div>
            </template>
        </FullWidthBox>
    </AppLayout>
</template>
