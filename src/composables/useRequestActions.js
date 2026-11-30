import { reactive, ref } from 'vue';
import api from '../helpers/api';
import { routeUrl } from '../helpers/route.js';
import { castResource } from '../types/responses.js';
import { useAuthStore } from '../stores/auth';
import {
    BOOKING_PENDING, IN_CONVERSATION, LOST, NEW, OFFER_SENT, RESERVATION_SUPPORT, WON,
    isFinished, isSupport,
} from '../pages/Requests/requestFlow.js';

/**
 * The request actions shared by the board, My follow-ups and the CRM Home:
 * which actions a card offers, which stage a card can be dragged to, and
 * the state of the dialogs (rendered by RequestDialogs.vue). `onSaved(id)`
 * runs after any change, to reload.
 */
export function useRequestActions({ onSaved = () => {}, onDeleted = null } = {}) {
    const auth = useAuthStore();
    const canChange = () => auth.can('simpleTasks.changeStatus');

    const options = ref({ statuses: [], sources: [], types: [], agents: [], lost_reasons: [], next_actions: [], offer_follow_up_on: '' });
    const dialogs = reactive({
        offer: null,
        accept: null,
        complete: null,
        completeOutcome: null,
        followUp: null,
        move: null,
        moveStatus: null,
        reopen: null,
        support: null,
        deleting: null,
    });
    const busy = ref(false);

    async function loadOptions() {
        const { data } = await api.get('/simple-tasks/options');
        options.value = castResource(data);
        return options.value;
    }

    async function saved(id) {
        Object.keys(dialogs).forEach((key) => { dialogs[key] = null; });
        await onSaved(id);
    }

    async function deleted(id) {
        Object.keys(dialogs).forEach((key) => { dialogs[key] = null; });
        await (onDeleted ?? onSaved)(id);
    }

    async function startConversation(task) {
        if (busy.value) return;
        busy.value = true;
        try {
            await api.post(`/simple-tasks/${task.id}/start`);
        } finally {
            busy.value = false;
            await onSaved(task.id);
        }
    }

    async function setReply(task, pending) {
        if (busy.value) return;
        busy.value = true;
        try {
            await api.put(`/simple-tasks/${task.id}/reply`, { pending });
        } finally {
            busy.value = false;
            await onSaved(task.id);
        }
    }

    const statusById = (id) => options.value.statuses.find((s) => s.id === id) ?? { id, name: '' };

    /** Whether a card can be dragged to this stage. */
    function canMoveTo(task, status) {
        if (! task || ! status || ! canChange() || isFinished(task) || task.status.id === status.id) {
            return false;
        }
        if (isSupport(task)) {
            return false; // support requests stay in Reservation support until Resolved
        }
        switch (status.id) {
            case IN_CONVERSATION: return [NEW, OFFER_SENT, BOOKING_PENDING].includes(task.status.id);
            case OFFER_SENT: return [NEW, IN_CONVERSATION].includes(task.status.id);
            case BOOKING_PENDING: return [IN_CONVERSATION, OFFER_SENT].includes(task.status.id);
            case RESERVATION_SUPPORT: return [NEW, IN_CONVERSATION].includes(task.status.id);
            default: return false;
        }
    }

    /** Dropping on a stage opens what that move needs: an offer, the accepted offer, or the next action. */
    function moveTo(task, status) {
        if (! canMoveTo(task, status)) return;
        if (status.id === OFFER_SENT) {
            dialogs.offer = task;
        } else if (status.id === BOOKING_PENDING) {
            dialogs.accept = task;
        } else {
            dialogs.move = task;
            dialogs.moveStatus = status;
        }
    }

    function complete(task, outcome = null) {
        dialogs.complete = task;
        dialogs.completeOutcome = outcome;
    }

    /** The ⋯ menu of a card. */
    function actionsFor(task) {
        const s = task.status.id;
        const active = ! isFinished(task);
        const change = canChange();
        const items = [{ label: 'View', href: routeUrl('simpleTasks.show', task.id) }];

        if (change && s === NEW && ! isSupport(task)) {
            items.push({ label: 'I replied: start handling', action: () => startConversation(task) });
        }
        if (change && [NEW, IN_CONVERSATION, OFFER_SENT].includes(s) && ! isSupport(task)) {
            items.push({ label: 'Add offer…', action: () => { dialogs.offer = task; } });
        }
        if (change && s === OFFER_SENT) {
            items.push({ label: 'Customer accepted…', action: () => { dialogs.accept = task; } });
            items.push({ label: 'Wants another option…', action: () => moveTo(task, statusById(IN_CONVERSATION)) });
        }
        if (change && active) {
            items.push({ label: 'Next action…', action: () => { dialogs.followUp = task; } });
            items.push(task.reply_pending
                ? { label: 'Reply reviewed', action: () => setReply(task, false) }
                : { label: 'Customer replied', action: () => setReply(task, true) });
            if (isSupport(task)) {
                items.push({ label: 'Resolved…', action: () => complete(task) });
            } else {
                if (s === BOOKING_PENDING) {
                    items.push({ label: 'Booking confirmed: Won…', action: () => complete(task, WON) });
                }
                items.push({ label: 'Lost…', danger: true, action: () => complete(task, LOST) });
            }
        }
        if (change && ! active) {
            items.push({ label: 'Reopen…', action: () => { dialogs.reopen = task; } });
        }
        if (auth.can('simpleTasks.create') && s === WON) {
            items.push({ label: 'New support request…', action: () => { dialogs.support = task; } });
        }
        if (auth.can('simpleTasks.delete')) {
            items.push({ label: 'Delete…', danger: true, action: () => { dialogs.deleting = task; } });
        }

        return items;
    }

    return { options, dialogs, busy, loadOptions, saved, deleted, canMoveTo, moveTo, complete, actionsFor, startConversation, setReply };
}
