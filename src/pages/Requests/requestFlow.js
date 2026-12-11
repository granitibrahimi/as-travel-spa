// Request stages and outcomes (ids from the API's SimpleTaskStatus enum).
export const NEW = 1;
export const IN_CONVERSATION = 5;
export const OFFER_SENT = 6;
export const BOOKING_PENDING = 7;
export const RESERVATION_SUPPORT = 8;
export const WON = 10;
export const LOST = 11;
export const RESOLVED = 12;
export const OUTCOME_UNKNOWN = 13;

// Kinds (SimpleTaskKind).
export const SALES = 1;
export const SUPPORT = 2;

export const isSupport = (task) => (task?.kind?.id ?? SALES) === SUPPORT;
export const isFinished = (task) => Boolean(task?.status?.finished);

/**
 * We wrote last on WhatsApp and the customer has not answered yet:
 * { from: who we wait for, since: 'dd.mm.yyyy HH:mm' of our last message },
 * or null (customer replied, request completed, or no WhatsApp chat).
 */
export function waitingForReply(task) {
    const since = task?.contact?.whatsapp?.waiting_since;
    if (! since || task.reply_pending || isFinished(task)) return null;
    return { from: task.contact?.person?.name || task.customer_name, since };
}

/**
 * When the next action is due: always 24 hours after the last action
 * (next_action_due_at, "d.m.Y H:i"). "Overdue · 29.11 14:05", "Due today
 * 18:30", "Due 01.12 09:10".
 */
export function dueText(task) {
    const due = task?.next_action_due_at;
    if (! due) {
        return '';
    }
    const day = due.slice(0, 5);
    const time = due.slice(11, 16);
    if (task.due_state === 'overdue') {
        return `Overdue · ${day} ${time}`;
    }
    if (task.due_state === 'today') {
        return `Due today ${time}`;
    }
    return `Due ${day} ${time}`;
}

/** Colours of the due chip: red when overdue, amber today, grey later. */
export function dueClass(task) {
    return {
        overdue: 'bg-red-100 text-red-700',
        today: 'bg-amber-100 text-amber-800',
        later: 'bg-gray-100 text-gray-600',
    }[task?.due_state] ?? 'bg-gray-100 text-gray-500';
}

/** Today as d.m.Y. */
export function today() {
    const d = new Date();
    return `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.${d.getFullYear()}`;
}

/** Money as 1.240,00 EUR. */
export function money(value, currency = 'EUR') {
    if (value === null || value === undefined || value === '') {
        return '—';
    }
    return `${Number(value).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${currency ?? ''}`.trim();
}

/** "1.240,00 EUR + 300,00 USD" from { EUR: 1240, USD: 300 }. */
export function moneyByCurrency(sums) {
    const entries = Object.entries(sums ?? {});
    return entries.length ? entries.map(([currency, value]) => money(value, currency)).join(' + ') : money(0);
}

/** First validation message of an axios error. */
export function firstError(error, fallback) {
    return Object.values(error.response?.data?.errors ?? {})[0]?.[0] ?? error.response?.data?.message ?? fallback;
}

/** Field => first message, for forms. */
export function fieldErrors(error) {
    return Object.fromEntries(Object.entries(error.response?.data?.errors ?? {}).map(([field, messages]) => [field, messages[0]]));
}
