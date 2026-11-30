<script setup>
import { computed, ref, watch } from 'vue';
import api from '../../helpers/api';
import ConfirmDialog from '../../components/ConfirmDialog.vue';
import InputText from '../../components/Form/InputText.vue';
import Select from '../../components/Form/Select.vue';
import Textarea from '../../components/Form/Textarea.vue';
import DatePicker from '../../components/Form/DatePicker.vue';
import { BOOKING_PENDING, RESERVATION_SUPPORT, fieldErrors, firstError } from './requestFlow.js';

/**
 * Record a priced offer sent to the customer: the agent pastes it as sent,
 * with which option it is and its price. Every offer stays on the same card.
 * A sales request moves to Offer sent with a follow-up date (suggested two
 * business days later; set it to the quote expiry, a booking hold, or the
 * date agreed with the customer).
 */
const props = defineProps({
    show: { type: Boolean, default: false },
    task: { type: Object, default: null },
    // Suggested follow-up (options.offer_follow_up_on).
    followUpOn: { type: String, default: '' },
});

const emit = defineEmits(['saved', 'cancel']);

const offerText = ref('');
const label = ref('');
const price = ref('');
const currency = ref('EUR');
const followUp = ref('');
const errors = ref({});
const error = ref('');
const processing = ref(false);

watch(() => props.show, (open) => {
    if (open) {
        offerText.value = '';
        label.value = '';
        price.value = '';
        currency.value = 'EUR';
        followUp.value = props.followUpOn;
        errors.value = {};
        error.value = '';
    }
});

const ready = computed(() => offerText.value.trim().length > 0);
const number = computed(() => (props.task?.offers_count ?? props.task?.offers?.length ?? 0) + 1);
// Booking pending / support requests keep their stage when an offer is added.
const movesCard = computed(() => ! [BOOKING_PENDING, RESERVATION_SUPPORT].includes(props.task?.status?.id) && ! props.task?.status?.finished);

async function save() {
    if (! ready.value || processing.value) {
        return;
    }

    processing.value = true;
    errors.value = {};
    error.value = '';

    try {
        await api.post(`/simple-tasks/${props.task.id}/offers`, {
            offer_text: offerText.value.trim(),
            label: label.value.trim() || null,
            price: price.value === '' ? null : String(price.value).replace(',', '.'),
            currency: currency.value,
            follow_up_on: movesCard.value ? (followUp.value || null) : null,
        });
        emit('saved');
    } catch (e) {
        if (e.response?.status !== 422 && e.response?.status !== 403) {
            throw e;
        }
        errors.value = fieldErrors(e);
        error.value = firstError(e, 'Could not save the offer.');
    } finally {
        processing.value = false;
    }
}
</script>

<template>
    <ConfirmDialog
        :show="show"
        size="lg"
        :title="task ? `Offer ${number} for #${task.id}` : 'Add offer'"
        :message="task ? `${task.customer_name}: paste the offer exactly as you sent it.${movesCard ? ' The request moves to Offer sent and comes back to you on the follow-up date.' : ''}` : ''"
        confirm-label="Save offer"
        :processing="processing"
        :confirm-disabled="! ready"
        @confirm="save"
        @cancel="emit('cancel')"
    >
        <div class="mt-4 space-y-3">
            <div class="grid grid-cols-1 gap-3 sm:grid-cols-4">
                <div class="sm:col-span-2">
                    <InputText v-model="label" label="Which option" placeholder="e.g. Option B · Rixos 5* AI" maxlength="255" :error="errors.label" />
                </div>
                <InputText v-model="price" label="Price" inputmode="decimal" placeholder="1240" :error="errors.price" />
                <Select v-model="currency" label="Currency" :options="['EUR', 'USD', 'CHF', 'GBP'].map((c) => ({ value: c, label: c }))" :placeholder="null" />
            </div>
            <Textarea v-model="offerText" label="Offer sent to the customer *" :rows="9" placeholder="Paste the offer text here…" :error="errors.offer_text" />
            <div v-if="movesCard" class="sm:w-60">
                <DatePicker v-model="followUp" label="Follow up on" />
                <p class="mt-1 text-xs text-gray-400">Suggested: two business days. Change it for quote expiry, a booking hold, an urgent departure or the date agreed with the customer.</p>
            </div>
        </div>
        <p v-if="error" class="mt-2 text-xs text-red-600">{{ error }}</p>
    </ConfirmDialog>
</template>
