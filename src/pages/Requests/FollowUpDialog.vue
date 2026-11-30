<script setup>
import { computed, ref, watch } from 'vue';
import api from '../../helpers/api';
import ConfirmDialog from '../../components/ConfirmDialog.vue';
import InputText from '../../components/Form/InputText.vue';
import Select from '../../components/Form/Select.vue';
import DatePicker from '../../components/Form/DatePicker.vue';
import { IN_CONVERSATION, NEW, OFFER_SENT, RESERVATION_SUPPORT, firstError, isSupport, today } from './requestFlow.js';

/**
 * Next action + due date, in three modes:
 * - follow-up: change the next action of the request where it is
 * - move: move an active request to `status` (a stage), with its next action
 * - reopen: put a completed request back on the board (pick the stage)
 */
const props = defineProps({
    show: { type: Boolean, default: false },
    task: { type: Object, default: null },
    mode: { type: String, default: 'follow-up' },
    // Target stage for mode "move".
    status: { type: Object, default: null },
    // Statuses from /simple-tasks/options, for mode "reopen".
    statuses: { type: Array, default: () => [] },
    nextActions: { type: Array, default: () => [] },
});

const emit = defineEmits(['saved', 'cancel']);

const nextAction = ref('');
const dueOn = ref('');
const reopenStatus = ref(null);
const error = ref('');
const processing = ref(false);

// What the next action usually is after a move.
function suggestedAction(statusId) {
    if (statusId === IN_CONVERSATION) {
        return props.task?.status?.id === OFFER_SENT ? 'Prepare revised offer' : 'Prepare offer';
    }
    if (statusId === RESERVATION_SUPPORT) {
        return 'Help customer';
    }
    return props.task?.next_action ?? '';
}

watch(() => props.show, (open) => {
    if (! open) {
        return;
    }
    error.value = '';
    if (props.mode === 'follow-up') {
        nextAction.value = props.task?.next_action ?? '';
        dueOn.value = props.task?.next_action_due_on ?? today();
    } else if (props.mode === 'move') {
        nextAction.value = suggestedAction(props.status?.id);
        dueOn.value = today();
    } else {
        reopenStatus.value = isSupport(props.task) ? RESERVATION_SUPPORT : IN_CONVERSATION;
        nextAction.value = isSupport(props.task) ? 'Help customer' : 'Reply to customer';
        dueOn.value = today();
    }
});

const reopenOptions = computed(() => props.statuses
    .filter((s) => ! s.finished && s.id !== NEW)
    .filter((s) => (isSupport(props.task) ? s.id === RESERVATION_SUPPORT : s.id !== RESERVATION_SUPPORT))
    .map((s) => ({ value: s.id, label: s.name })));

const title = computed(() => {
    if (! props.task) {
        return '';
    }
    if (props.mode === 'move') {
        return `Move #${props.task.id} to ${props.status?.name}`;
    }
    if (props.mode === 'reopen') {
        return `Reopen #${props.task.id}`;
    }
    return `Next action for #${props.task.id}`;
});

const message = computed(() => {
    if (! props.task) {
        return '';
    }
    if (props.mode === 'reopen') {
        return `${props.task.customer_name}: it goes back on the board with this next action.`;
    }
    return `${props.task.customer_name}: what needs doing next, and by when. A date in the future keeps it active and brings it back to My follow-ups on that day.`;
});

const ready = computed(() => (props.mode !== 'reopen' || (nextAction.value.trim() && dueOn.value && reopenStatus.value)));

async function save() {
    if (processing.value || ! ready.value) {
        return;
    }
    processing.value = true;
    error.value = '';
    const url = `/simple-tasks/${props.task.id}`;
    const payload = { next_action: nextAction.value.trim() || null, next_action_due_on: dueOn.value || null };

    try {
        if (props.mode === 'move') {
            await api.put(`${url}/status`, { status: props.status.id, ...payload });
        } else if (props.mode === 'reopen') {
            await api.post(`${url}/reopen`, { status: reopenStatus.value, ...payload });
        } else {
            await api.put(`${url}/follow-up`, payload);
        }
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

function setDays(days) {
    const d = new Date();
    let left = days;
    while (left > 0) {
        d.setDate(d.getDate() + 1);
        if (d.getDay() !== 0 && d.getDay() !== 6) {
            left--;
        }
    }
    dueOn.value = `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.${d.getFullYear()}`;
}
</script>

<template>
    <ConfirmDialog
        :show="show"
        :title="title"
        :message="message"
        :confirm-label="mode === 'move' ? `Move to ${status?.name}` : (mode === 'reopen' ? 'Reopen' : 'Save')"
        :processing="processing"
        :confirm-disabled="! ready"
        @confirm="save"
        @cancel="emit('cancel')"
    >
        <div class="mt-4 space-y-3">
            <Select v-if="mode === 'reopen'" v-model="reopenStatus" label="Back to *" :options="reopenOptions" :placeholder="null" />
            <InputText v-model="nextAction" label="Next action" list="request-next-actions" maxlength="255" placeholder="e.g. Reply to customer" />
            <datalist id="request-next-actions">
                <option v-for="action in nextActions" :key="action" :value="action" />
            </datalist>
            <div>
                <DatePicker v-model="dueOn" label="Due on" />
                <div class="mt-1 flex flex-wrap gap-1 text-xs">
                    <button type="button" class="rounded border border-gray-300 px-2 py-0.5 hover:bg-gray-50" @click="dueOn = today()">Today</button>
                    <button type="button" class="rounded border border-gray-300 px-2 py-0.5 hover:bg-gray-50" @click="setDays(1)">Next business day</button>
                    <button type="button" class="rounded border border-gray-300 px-2 py-0.5 hover:bg-gray-50" @click="setDays(2)">In 2 business days</button>
                    <button type="button" class="rounded border border-gray-300 px-2 py-0.5 hover:bg-gray-50" @click="setDays(5)">In a week</button>
                </div>
            </div>
        </div>
        <p v-if="error" class="mt-2 text-xs text-red-600">{{ error }}</p>
    </ConfirmDialog>
</template>
