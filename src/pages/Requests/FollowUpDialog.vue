<script setup>
import { computed, ref, watch } from 'vue';
import api from '../../helpers/api';
import ConfirmDialog from '../../components/ConfirmDialog.vue';
import InputText from '../../components/Form/InputText.vue';
import Select from '../../components/Form/Select.vue';
import { IN_CONVERSATION, NEW, OFFER_SENT, RESERVATION_SUPPORT, firstError, isSupport } from './requestFlow.js';

/**
 * Next action, in three modes (the due time is always 24 hours after the
 * last action, set by the API):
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
    } else if (props.mode === 'move') {
        nextAction.value = suggestedAction(props.status?.id);
    } else {
        reopenStatus.value = isSupport(props.task) ? RESERVATION_SUPPORT : IN_CONVERSATION;
        nextAction.value = isSupport(props.task) ? 'Help customer' : 'Reply to customer';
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
    return `${props.task.customer_name}: what needs doing next.`;
});

const ready = computed(() => (props.mode !== 'reopen' || (nextAction.value.trim() && reopenStatus.value)));

async function save() {
    if (processing.value || ! ready.value) {
        return;
    }
    processing.value = true;
    error.value = '';
    const url = `/simple-tasks/${props.task.id}`;
    const payload = { next_action: nextAction.value.trim() || null };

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
            <p class="text-xs text-gray-500">Due 24 hours after this change. Every action on the request moves it again.</p>
        </div>
        <p v-if="error" class="mt-2 text-xs text-red-600">{{ error }}</p>
    </ConfirmDialog>
</template>
