<script setup>
import { RouterLink, useRouter } from 'vue-router';
import { formatPhone } from '../../helpers/phone.js';
import { routeUrl } from '../../helpers/route.js';
import DropdownMenu from '../../components/DropdownMenu.vue';
import FromBossBadge from './FromBossBadge.vue';
import ViewersBadge from './ViewersBadge.vue';
import SourceIcon from './SourceIcon.vue';
import TypeBadge from './TypeBadge.vue';
import SpamBadge from './SpamBadge.vue';
import WhatsAppUnreadBadge from '../../components/Whatsapp/WhatsAppUnreadBadge.vue';
import { requestStatusClass } from './statusClass.js';
import { dueClass, dueText, isSupport, waitingForReply } from './requestFlow.js';

/**
 * A request card for the board, My follow-ups and the CRM Home: customer,
 * channel, trip, urgency, owner and the next action with its due date.
 * Clicking the card opens the request. Attributes (draggable, drag events,
 * classes) go on the card itself.
 */
defineProps({
    task: { type: Object, required: true },
    actions: { type: Array, default: () => [] },
    // Show the stage badge (lists that mix stages).
    showStatus: { type: Boolean, default: false },
    // Show the "⠿" drag handle.
    draggableHint: { type: Boolean, default: false },
});

const router = useRouter();

// Clicking anywhere on a card opens the request, except on its own links,
// buttons and menu (and not when the user was selecting text).
function open(event, task) {
    if (event.target.closest('a, button, input, textarea, select, [role="menu"], [role="menuitem"]')) return;
    if (window.getSelection()?.toString()) return;
    const url = routeUrl('simpleTasks.show', task.id);
    if (event.metaKey || event.ctrlKey) {
        window.open(router.resolve(url).href, '_blank');
        return;
    }
    router.push(url);
}
</script>

<template>
    <div
        class="cursor-pointer rounded-lg border bg-white p-3 shadow-sm hover:border-red-200"
        :class="[
            (task.from_flamur || task.from_vesa) ? 'border-2 border-red-600 ring-1 ring-red-200' : task.urgent ? 'border-red-300' : 'border-gray-200',
            task.spam ? '!border-orange-300 !bg-orange-50' : '',
        ]"
        @click="open($event, task)"
    >
        <div v-if="task.from_flamur || task.from_vesa" class="mb-1.5 flex gap-1"><FromBossBadge :task="task" /></div>
        <div class="flex items-start justify-between gap-2">
            <RouterLink :to="routeUrl('simpleTasks.show', task.id)" class="min-w-0 font-medium text-gray-900 hover:text-red-600">#{{ task.id }} · {{ task.customer_name }}</RouterLink>
            <div class="flex shrink-0 items-center gap-1">
                <WhatsAppUnreadBadge :whatsapp="task.contact?.whatsapp" :phone="task.contact?.reference" />
                <span v-if="task.urgent" class="rounded bg-red-600 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-white">Urgent</span>
                <SpamBadge v-if="task.spam" />
                <span v-if="draggableHint" class="select-none text-gray-300" title="Drag to move">⠿</span>
                <DropdownMenu v-if="actions.length" :items="actions" />
            </div>
        </div>

        <div v-if="showStatus || isSupport(task) || task.reply_pending || waitingForReply(task) || task.support_label" class="mt-1 flex flex-wrap gap-1">
            <span v-if="showStatus" class="rounded px-1.5 py-0.5 text-[11px] font-medium" :class="requestStatusClass(task.status)">{{ task.status.name }}</span>
            <span v-if="isSupport(task) && ! showStatus" class="rounded bg-cyan-50 px-1.5 py-0.5 text-[11px] font-medium text-cyan-800">Support<template v-if="task.related_task_id"> · #{{ task.related_task_id }}</template></span>
            <span v-if="task.reply_pending" class="rounded bg-blue-600 px-1.5 py-0.5 text-[11px] font-semibold text-white" :title="task.reply_at">Customer replied</span>
            <span v-if="waitingForReply(task)" class="rounded bg-amber-50 px-1.5 py-0.5 text-[11px] font-medium text-amber-800" :title="`Waiting for reply from: ${waitingForReply(task).from}, we wrote ${waitingForReply(task).since}`">Waiting for reply · {{ waitingForReply(task).since }}</span>
            <span v-if="task.support_label" class="rounded bg-gray-100 px-1.5 py-0.5 text-[11px] text-gray-700">{{ task.support_label.name }}</span>
        </div>

        <ViewersBadge :viewers="task.viewers ?? []" class="mt-1" />
        <p class="mt-1 flex items-center gap-2 text-xs text-gray-500">
            <SourceIcon :source="task.source" badge />
            <span v-if="task.customer_contact" class="truncate">{{ formatPhone(task.customer_contact) }}</span>
        </p>
        <p v-if="task.type || task.parent_destinations?.length || task.parent_destination || task.specific_hotel || task.combo" class="mt-1 text-xs text-gray-700">
            <TypeBadge :type="task.type" class="mr-1" />
            <span v-if="task.combo" class="mr-1 rounded bg-indigo-100 px-1 py-0.5 text-[10px] font-semibold uppercase text-indigo-700">Combo</span>
            {{ [(task.parent_destinations ?? []).map((d) => d.name).join(', ') || task.parent_destination?.name, task.specific_hotel].filter(Boolean).join(' · ') }}
        </p>
        <p v-if="task.description" class="mt-1 line-clamp-2 text-xs text-gray-500">{{ task.description }}</p>

        <p v-if="task.offers_count" class="mt-1 text-xs"><span class="rounded bg-green-50 px-1.5 py-0.5 text-green-700">{{ task.offers_count }} {{ task.offers_count === 1 ? 'offer' : 'offers' }} sent</span></p>

        <div v-if="(task.next_action || task.next_action_due_at) && ! task.status.finished" class="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 rounded bg-gray-50 px-2 py-1 text-xs">
            <span class="font-medium text-gray-700">{{ task.next_action || 'Next action' }}</span>
            <span v-if="task.next_action_due_at" class="rounded px-1.5 py-0.5 font-medium" :class="dueClass(task)">{{ dueText(task) }}</span>
        </div>

        <div class="mt-2 flex items-center justify-between gap-2 text-xs text-gray-400">
            <span :title="task.created_at">{{ task.status.finished ? task.finished_since : task.created_since }}</span>
            <span v-if="task.assigned_to" class="truncate rounded bg-amber-50 px-1.5 py-0.5 text-amber-700">{{ task.assigned_to.name }}</span>
            <span v-else-if="! task.status.finished" class="rounded bg-red-50 px-1.5 py-0.5 text-red-600">Not assigned</span>
        </div>
    </div>
</template>
