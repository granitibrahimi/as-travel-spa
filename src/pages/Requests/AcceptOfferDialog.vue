<script setup>
import { computed, ref, watch } from 'vue';
import api from '../../helpers/api';
import { castResource } from '../../types/responses.js';
import ConfirmDialog from '../../components/ConfirmDialog.vue';
import DatePicker from '../../components/Form/DatePicker.vue';
import { firstError, money } from './requestFlow.js';

/**
 * The customer accepted an offer: pick which one. The request moves to
 * Booking pending with "Confirm booking" due on the chosen date.
 */
const props = defineProps({
    show: { type: Boolean, default: false },
    task: { type: Object, default: null },
});

const emit = defineEmits(['saved', 'cancel']);

const offers = ref([]);
const offerId = ref(null);
const dueOn = ref('');
const error = ref('');
const processing = ref(false);
const loading = ref(false);

function nextBusinessDay() {
    const d = new Date();
    do {
        d.setDate(d.getDate() + 1);
    } while (d.getDay() === 0 || d.getDay() === 6);
    return `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.${d.getFullYear()}`;
}

watch(() => props.show, async (open) => {
    if (! open) {
        return;
    }
    error.value = '';
    dueOn.value = nextBusinessDay();
    offers.value = props.task?.offers ?? [];
    // Board cards don't carry the offers: load them.
    if (! props.task?.offers) {
        loading.value = true;
        try {
            const { data } = await api.get(`/simple-tasks/${props.task.id}`);
            offers.value = castResource(data).offers ?? [];
        } finally {
            loading.value = false;
        }
    }
    const last = offers.value[offers.value.length - 1];
    offerId.value = last ? (last.id ?? 'legacy') : null;
});

const ready = computed(() => ! loading.value);

async function save() {
    if (processing.value) {
        return;
    }
    processing.value = true;
    error.value = '';
    try {
        await api.post(`/simple-tasks/${props.task.id}/accept`, {
            offer_id: offerId.value === 'legacy' ? null : offerId.value,
            next_action_due_on: dueOn.value || null,
        });
        emit('saved');
    } catch (e) {
        if (e.response?.status !== 422 && e.response?.status !== 403) {
            throw e;
        }
        error.value = firstError(e, 'Could not save.');
    } finally {
        processing.value = false;
    }
}
</script>

<template>
    <ConfirmDialog
        :show="show"
        size="lg"
        :title="task ? `#${task.id} accepted an offer` : ''"
        :message="task ? `${task.customer_name}: the request moves to Booking pending while you secure availability, collect the required payment and get the confirmation.` : ''"
        confirm-label="Move to Booking pending"
        :processing="processing"
        :confirm-disabled="! ready"
        @confirm="save"
        @cancel="emit('cancel')"
    >
        <div class="mt-4 space-y-3">
            <p v-if="loading" class="text-sm text-gray-400">Loading offers…</p>
            <p v-else-if="! offers.length" class="rounded border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">No offer is recorded on this request. You can still move it on.</p>
            <fieldset v-else class="space-y-2">
                <legend class="mb-1 text-sm font-medium text-gray-700">Which offer did the customer accept?</legend>
                <label
                    v-for="(offer, index) in offers"
                    :key="offer.id ?? 'legacy'"
                    class="flex cursor-pointer gap-3 rounded border p-2 text-sm"
                    :class="offerId === (offer.id ?? 'legacy') ? 'border-red-400 bg-red-50' : 'border-gray-200 hover:bg-gray-50'"
                >
                    <input v-model="offerId" type="radio" :value="offer.id ?? 'legacy'" class="mt-1">
                    <span class="min-w-0 flex-1">
                        <span class="font-medium">Offer {{ index + 1 }}<template v-if="offer.label"> · {{ offer.label }}</template></span>
                        <span v-if="offer.price !== null && offer.price !== undefined" class="ml-2 text-green-700">{{ money(offer.price, offer.currency) }}</span>
                        <span class="block text-xs text-gray-400">{{ offer.created_at }}</span>
                        <span class="mt-1 line-clamp-2 block whitespace-pre-line text-xs text-gray-600">{{ offer.offer_text }}</span>
                    </span>
                </label>
            </fieldset>
            <div class="sm:w-60">
                <DatePicker v-model="dueOn" label="Confirm booking by" />
            </div>
        </div>
        <p v-if="error" class="mt-2 text-xs text-red-600">{{ error }}</p>
    </ConfirmDialog>
</template>
