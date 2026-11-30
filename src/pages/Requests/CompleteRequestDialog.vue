<script setup>
import { computed, ref, watch } from 'vue';
import api from '../../helpers/api';
import { castResource } from '../../types/responses.js';
import ConfirmDialog from '../../components/ConfirmDialog.vue';
import InputText from '../../components/Form/InputText.vue';
import Select from '../../components/Form/Select.vue';
import Textarea from '../../components/Form/Textarea.vue';
import DatePicker from '../../components/Form/DatePicker.vue';
import NiceCheckbox from '../../components/Form/NiceCheckbox.vue';
import { LOST, RESOLVED, WON, fieldErrors, firstError, isSupport, money, today } from './requestFlow.js';

/**
 * Complete a request with its outcome. Sales: Won (booking confirmed and
 * the required payment received) or Lost (with a reason). Support:
 * Resolved (what was done). It leaves the board and the follow-ups.
 */
const props = defineProps({
    show: { type: Boolean, default: false },
    task: { type: Object, default: null },
    lostReasons: { type: Array, default: () => [] },
    // Preselect Won or Lost.
    outcome: { type: Number, default: null },
});

const emit = defineEmits(['saved', 'cancel']);

const form = ref({});
const invoices = ref([]);
const errors = ref({});
const error = ref('');
const processing = ref(false);

watch(() => props.show, async (open) => {
    if (! open) {
        return;
    }
    errors.value = {};
    error.value = '';
    const support = isSupport(props.task);
    form.value = {
        outcome: support ? RESOLVED : (props.outcome ?? WON),
        customer_invoice_id: null,
        booking_reference: '',
        sale_value: '',
        sale_currency: 'EUR',
        confirmed_on: today(),
        payment_received: false,
        lost_reason: null,
        outcome_note: '',
    };
    invoices.value = [];
    if (! support) {
        try {
            const { data } = await api.get(`/simple-tasks/${props.task.id}/invoices`);
            invoices.value = castResource(data).invoices ?? [];
        } catch {
            invoices.value = [];
        }
    }
});

const support = computed(() => isSupport(props.task));
const outcomeOptions = computed(() => (support.value
    ? [{ value: RESOLVED, label: 'Resolved' }]
    : [{ value: WON, label: 'Won: booking confirmed' }, { value: LOST, label: 'Lost: no booking' }]));
const reasonOptions = computed(() => props.lostReasons.map((r) => ({ value: r.id, label: r.name })));
const invoiceOptions = computed(() => invoices.value.map((i) => ({
    value: i.id,
    label: `${i.gen_id} · ${i.customer?.name ?? ''} · ${money(i.amount)}${i.paid ? ' · paid' : ` · paid ${money(i.paid_amount)}`}`,
})));

// Picking the invoice fills the reference and value.
watch(() => form.value.customer_invoice_id, (id) => {
    const invoice = invoices.value.find((i) => i.id === id);
    if (invoice) {
        form.value.booking_reference = invoice.gen_id;
        form.value.sale_value = String(invoice.amount);
        form.value.sale_currency = 'EUR';
        if (invoice.paid) {
            form.value.payment_received = true;
        }
    }
});

async function save() {
    if (processing.value) {
        return;
    }
    processing.value = true;
    errors.value = {};
    error.value = '';
    const f = form.value;
    try {
        await api.post(`/simple-tasks/${props.task.id}/complete`, {
            outcome: f.outcome,
            ...(f.outcome === WON ? {
                customer_invoice_id: f.customer_invoice_id || null,
                booking_reference: f.booking_reference.trim() || null,
                sale_value: String(f.sale_value).replace(',', '.') || null,
                sale_currency: f.sale_currency,
                confirmed_on: f.confirmed_on || null,
                payment_received: f.payment_received,
            } : {}),
            ...(f.outcome === LOST ? { lost_reason: f.lost_reason } : {}),
            outcome_note: f.outcome_note.trim() || null,
        });
        emit('saved');
    } catch (e) {
        if (e.response?.status !== 422 && e.response?.status !== 403) {
            throw e;
        }
        errors.value = fieldErrors(e);
        error.value = Object.keys(errors.value).length ? '' : firstError(e, 'Could not save.');
    } finally {
        processing.value = false;
    }
}
</script>

<template>
    <ConfirmDialog
        :show="show"
        size="lg"
        :title="task ? `Complete #${task.id}` : ''"
        :message="task ? `${task.customer_name}: it leaves the board and the follow-ups, and stays findable under Completed.` : ''"
        :confirm-label="form.outcome === WON ? 'Record Won' : (form.outcome === LOST ? 'Record Lost' : 'Record Resolved')"
        :confirm-variant="form.outcome === LOST ? 'danger' : 'primary'"
        :processing="processing"
        @confirm="save"
        @cancel="emit('cancel')"
    >
        <div class="mt-4 space-y-3">
            <div class="flex gap-2">
                <button
                    v-for="option in outcomeOptions"
                    :key="option.value"
                    type="button"
                    class="flex-1 rounded border px-3 py-2 text-sm font-medium"
                    :class="form.outcome === option.value
                        ? (option.value === LOST ? 'border-gray-600 bg-gray-700 text-white' : 'border-green-600 bg-green-600 text-white')
                        : 'border-gray-300 hover:bg-gray-50'"
                    @click="form.outcome = option.value"
                >{{ option.label }}</button>
            </div>

            <template v-if="form.outcome === WON">
                <Select v-if="invoiceOptions.length" v-model="form.customer_invoice_id" label="Invoice of the booking" :options="invoiceOptions" placeholder="Not invoiced / pick later" :error="errors.customer_invoice_id" />
                <div class="grid grid-cols-1 gap-3 sm:grid-cols-4">
                    <div class="sm:col-span-2">
                        <InputText v-model="form.booking_reference" label="Booking reference *" maxlength="100" placeholder="Invoice no., PNR or hotel confirmation" :error="errors.booking_reference" />
                    </div>
                    <InputText v-model="form.sale_value" label="Sale value *" inputmode="decimal" :error="errors.sale_value" />
                    <Select v-model="form.sale_currency" label="Currency" :options="['EUR', 'USD', 'CHF', 'GBP'].map((c) => ({ value: c, label: c }))" :placeholder="null" />
                </div>
                <div class="grid grid-cols-1 items-end gap-3 sm:grid-cols-2">
                    <DatePicker v-model="form.confirmed_on" label="Confirmed on *" :error="errors.confirmed_on" />
                    <div class="pb-1">
                        <NiceCheckbox v-model="form.payment_received" label="Required payment received" :error="errors.payment_received" />
                    </div>
                </div>
            </template>

            <Select v-if="form.outcome === LOST" v-model="form.lost_reason" label="Why was it lost? *" :options="reasonOptions" :error="errors.lost_reason" />

            <Textarea
                v-model="form.outcome_note"
                :label="form.outcome === RESOLVED ? 'What was done? *' : 'Note'"
                :rows="3"
                maxlength="2000"
                :placeholder="form.outcome === RESOLVED ? 'e.g. Return date changed to 12.07, new ticket sent to the customer' : 'Optional'"
                :error="errors.outcome_note"
            />
        </div>
        <p v-if="error" class="mt-2 text-xs text-red-600">{{ error }}</p>
    </ConfirmDialog>
</template>
