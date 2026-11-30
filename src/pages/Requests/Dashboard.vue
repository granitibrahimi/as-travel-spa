<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue';
import { RouterLink } from 'vue-router';
import api from '../../helpers/api';
import { routeUrl } from '../../helpers/route.js';
import { castResource } from '../../types/responses.js';
import { useAuthStore } from '../../stores/auth';
import AppLayout from '../../layouts/AppLayout.vue';
import Loader from '../../components/Loader.vue';
import { requestStatusDotClass } from './statusClass.js';
import { getEcho } from '../../helpers/echo';
import { flip } from '../../composables/useFlip.js';
import { useListFilters } from '../../composables/useListFilters.js';
import { useLiveFilters } from '../../composables/useLiveFilters.js';
import { useRequestActions } from '../../composables/useRequestActions.js';
import RequestFilters from './RequestFilters.vue';
import RequestCard from './RequestCard.vue';
import RequestDialogs from './RequestDialogs.vue';

const REFRESH_MS = 60_000;

// What each column is for, under its title.
const COLUMN_HINTS = {
    1: 'Needs review or a first reply',
    5: 'Collecting details, preparing an offer',
    6: 'Customer is deciding',
    7: 'Accepted: securing, payment, confirmation',
    8: 'Help with a confirmed booking',
};

const auth = useAuthStore();
const canAssign = computed(() => auth.can('simpleTasks.assign'));
const canChangeStatus = computed(() => auth.can('simpleTasks.changeStatus'));
const canSeeBoard = computed(() => auth.can('simpleTasks.dashboard'));

const board = ref(null);
const loading = ref(false);

const actions = useRequestActions({ onSaved: (id) => fetchBoard({ quiet: true, highlight: id ? [id] : [] }) });
const options = actions.options;
const dialogOpen = computed(() => Object.values(actions.dialogs).some(Boolean));

// Filters (a subset of the list's), applied on the server and kept in the URL.
// The agent filter is set from the agent cards, not a dropdown.
const { filters, applied, apply, clear } = useListFilters(
    { q: '', status: '', assigned_to: '', source: [], date_from: '', date_to: '' },
    async (params, { signal }) => (canSeeBoard.value ? fetchBoard({ params, signal }) : null),
);
useLiveFilters(filters, applied, apply);

// The agent filter as the agent cards use it: an agent id, 'none', or null (everyone).
const agentFilter = computed(() => {
    const value = filters.assigned_to;
    if (value === '' || value === null || value === undefined) {
        return null;
    }
    return value === 'none' ? 'none' : Number(value);
});

const boardEl = ref(null);
// Counters only animate once the first load is on screen.
const animateCounts = ref(false);

/**
 * Load the board. Once it is on screen, cards glide to their new column
 * (FLIP) and new ones pop in; `highlight` flashes the requests that changed.
 */
async function fetchBoard({ quiet = false, highlight = [], params = null, signal = undefined } = {}) {
    if (! quiet) {
        loading.value = true;
    }

    try {
        const { data } = await api.get('/simple-tasks/dashboard', {
            params: { ...(params ?? applied.value), page: undefined },
            signal,
        });
        const next = castResource(data);

        if (board.value && boardEl.value) {
            await flip(boardEl.value, () => { board.value = next; }, { highlight });
        } else {
            board.value = next;
            await nextTick();
            animateCounts.value = true;
        }
    } finally {
        loading.value = false;
    }
}

// --- Live updates over Reverb: every change to a request pings private-simple-tasks ---
const CHANNEL = 'simple-tasks';
const live = ref(false);
const lastEvent = ref(null);
let channel = null;
let pending = new Set();
let debounce = null;
let retry = null;

function onLiveChange(payload) {
    // Opening or leaving a request only refreshes its working icon: no flash.
    if (payload.change !== 'Opened' && payload.change !== 'Left') {
        pending.add(payload.id);
    }
    lastEvent.value = {
        text: `#${payload.id} ${String(payload.change ?? 'updated').toLowerCase()}${payload.by ? ` by ${payload.by}` : ''}`,
        at: Date.now(),
    };

    // A drag or a dialog in progress: the reload happens when it finishes.
    clearTimeout(debounce);
    debounce = setTimeout(() => {
        if (dragging.value || dialogOpen.value || assigning.value) {
            debounce = setTimeout(() => onLiveChange(payload), 1500);
            return;
        }
        const ids = [...pending];
        pending = new Set();
        fetchBoard({ quiet: true, highlight: ids });
    }, 350);
}

function subscribe() {
    const echo = getEcho();

    if (! echo) {
        // Echo connects on login/boot; try again shortly.
        retry = setTimeout(subscribe, 1500);
        return;
    }

    channel = echo.private(CHANNEL);
    channel.listen('.changed', onLiveChange);
    channel.subscribed?.(() => { live.value = true; });
    channel.error?.(() => { live.value = false; });
}

function unsubscribe() {
    clearTimeout(retry);
    clearTimeout(debounce);
    if (channel) {
        getEcho()?.leave(`private-${CHANNEL}`);
        channel = null;
    }
    live.value = false;
}

function toggleAgent(value) {
    filters.assigned_to = agentFilter.value === value ? '' : String(value);
}

const columns = computed(() => (board.value?.columns ?? []).map((column) => ({ ...column, count: column.total })));

const agents = computed(() => board.value?.agents ?? null);
const filterName = computed(() => {
    if (agentFilter.value === 'none') {
        return 'Not assigned';
    }
    return agents.value?.find((agent) => agent.id === agentFilter.value)?.name ?? null;
});

// Quiet auto-refresh while the tab is visible and nothing is in progress.
let timer = null;

onMounted(async () => {
    if (! canSeeBoard.value) {
        return;
    }

    subscribe();
    // Fallback refresh, in case the live connection drops.
    timer = setInterval(() => {
        if (document.visibilityState === 'visible' && ! dragging.value && ! dialogOpen.value && ! assigning.value) {
            fetchBoard({ quiet: true });
        }
    }, REFRESH_MS);

    await actions.loadOptions();
});

onBeforeUnmount(() => {
    clearInterval(timer);
    unsubscribe();
});

// --- Moving requests: drag a card onto a column (the move asks for what it needs) or onto an agent (assigns, stays in its column) ---
const dragging = ref(null); // the task being dragged
const dropTarget = ref(null); // 'status-<id>' | 'agent-<id>' while hovering

function onDragStart(event, task) {
    dragging.value = task;
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', String(task.id));
}

function onDragEnd() {
    dragging.value = null;
    dropTarget.value = null;
}

function onDropOnColumn(status) {
    const task = dragging.value;
    onDragEnd();
    actions.moveTo(task, status);
}

const assigning = ref(false);
const assignError = ref('');

async function onDropOnAgent(agent) {
    const task = dragging.value;
    onDragEnd();

    if (! task || ! canAssign.value || task.assigned_to?.id === agent.id || assigning.value) {
        return;
    }

    assigning.value = true;
    try {
        await api.put(`/simple-tasks/${task.id}/assignee`, { assigned_to: agent.id });
    } catch (error) {
        if (error.response?.status !== 422 && error.response?.status !== 403) {
            throw error;
        }
        assignError.value = Object.values(error.response?.data?.errors ?? {})[0]?.[0] ?? 'Could not assign the request.';
    } finally {
        assigning.value = false;
        await fetchBoard({ quiet: true, highlight: [task.id] });
    }
}

const draggable = computed(() => canAssign.value || canChangeStatus.value);
</script>

<template>
    <AppLayout title="Requests dashboard" fluid>
        <div class="mb-4 flex flex-wrap items-start justify-between gap-3">
            <RequestFilters
                v-if="canSeeBoard"
                compact
                class="min-w-0 flex-1"
                :filters="filters"
                :options="options"
                @clear="clear"
            />

            <div class="flex shrink-0 items-center gap-2 pt-1">
                <span v-if="lastEvent" :key="lastEvent.at" class="live-event hidden text-xs text-gray-500 2xl:inline">{{ lastEvent.text }}</span>
                <span
                    class="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium"
                    :class="live ? 'bg-green-50 text-green-700' : 'bg-gray-100 text-gray-500'"
                    :title="live ? 'New and changed requests appear here instantly' : 'Not connected: refreshing every minute'"
                >
                    <span class="relative flex h-2 w-2">
                        <span v-if="live" class="absolute inline-flex h-full w-full animate-ping rounded-full bg-green-400 opacity-75" />
                        <span class="relative inline-flex h-2 w-2 rounded-full" :class="live ? 'bg-green-500' : 'bg-gray-400'" />
                    </span>
                    {{ live ? 'Live' : 'Offline' }}
                </span>
                <span v-if="loading && board" class="text-xs text-gray-400">Refreshing…</span>
                <RouterLink v-if="auth.can('simpleTasks.create')" :to="routeUrl('simpleTasks.create')" class="inline-block rounded bg-red-600 px-3 py-1.5 text-sm text-white hover:bg-red-700">+ New request</RouterLink>
                <RouterLink :to="routeUrl('simpleTasks.followUps')" class="inline-block rounded border border-gray-300 bg-white px-3 py-1.5 text-sm hover:bg-gray-50">My follow-ups</RouterLink>
                <RouterLink :to="routeUrl('simpleTasks.completed')" class="inline-block rounded border border-gray-300 bg-white px-3 py-1.5 text-sm hover:bg-gray-50">Completed</RouterLink>
                <RouterLink :to="routeUrl('simpleTasks.list')" class="inline-block rounded border border-gray-300 bg-white px-3 py-1.5 text-sm hover:bg-gray-50">List view</RouterLink>
            </div>
        </div>

        <p v-if="! canSeeBoard" class="rounded-lg border border-gray-200 bg-white p-6 text-center text-sm text-gray-500">
            You don't have access to the requests board.
            <RouterLink :to="routeUrl('simpleTasks.list')" class="text-red-600 hover:underline">Open the list instead</RouterLink>.
        </p>

        <Loader v-else-if="! board" />

        <template v-else>
            <!-- Agents: who is holding how many waiting requests. Drop a card on an agent to assign it. -->
            <section v-if="agents" class="mb-4 rounded-lg border border-gray-200 bg-white p-3">
                <div class="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <h2 class="text-sm font-semibold uppercase text-gray-600">Agents</h2>
                    <p class="text-xs text-gray-400">
                        Active = on the board, not spam · Offers / won / lost since {{ board.stats_from }}
                        <template v-if="canAssign"> · Drop a card on an agent to assign it (it stays in its column)</template>
                    </p>
                </div>

                <div class="flex gap-2 overflow-x-auto pb-1">
                    <button
                        type="button"
                        class="min-w-36 shrink-0 rounded-lg border px-3 py-2 text-left"
                        :class="agentFilter === 'none' ? 'border-red-500 bg-red-50' : 'border-gray-200 hover:bg-gray-50'"
                        @click="toggleAgent('none')"
                    >
                        <span class="block text-sm font-medium text-gray-900">Not assigned</span>
                        <span class="mt-1 block text-2xl font-semibold" :class="board.unassigned ? 'text-red-600' : 'text-gray-300'"><span :key="board.unassigned" class="inline-block" :class="animateCounts && 'count-bump'">{{ board.unassigned }}</span></span>
                        <span class="block text-xs text-gray-400">waiting for an agent</span>
                    </button>

                    <button
                        v-for="agent in agents"
                        :key="agent.id"
                        type="button"
                        class="min-w-44 shrink-0 rounded-lg border px-3 py-2 text-left transition"
                        :class="[
                            agentFilter === agent.id ? 'border-red-500 bg-red-50' : 'border-gray-200 hover:bg-gray-50',
                            dropTarget === `agent-${agent.id}` ? 'ring-2 ring-red-300' : '',
                        ]"
                        @click="toggleAgent(agent.id)"
                        @dragover.prevent="dragging && canAssign && (dropTarget = `agent-${agent.id}`)"
                        @dragleave="dropTarget === `agent-${agent.id}` && (dropTarget = null)"
                        @drop.prevent="onDropOnAgent(agent)"
                    >
                        <span class="block truncate text-sm font-medium text-gray-900">{{ agent.name }}</span>
                        <span class="mt-1 flex items-baseline gap-1">
                            <span :key="agent.waiting" class="inline-block text-2xl font-semibold" :class="[agent.waiting ? 'text-amber-600' : 'text-gray-300', animateCounts && 'count-bump']">{{ agent.waiting }}</span>
                            <span class="text-xs text-gray-400">active</span>
                            <span v-if="agent.overdue" class="ml-1 rounded bg-red-100 px-1.5 py-0.5 text-xs font-medium text-red-700">{{ agent.overdue }} overdue</span>
                        </span>
                        <span class="block text-xs text-gray-500">
                            <template v-if="agent.oldest_waiting_since">Oldest {{ agent.oldest_waiting_since }}</template>
                            <template v-else>Nothing waiting</template>
                        </span>
                        <span class="block text-xs text-gray-400">{{ agent.offers_sent }} offers · {{ agent.won ?? 0 }} won · {{ agent.lost ?? 0 }} lost</span>
                    </button>
                </div>
            </section>

            <p v-if="filterName" class="mb-3 text-sm text-gray-600">
                Showing requests for <span class="font-medium">{{ filterName }}</span> ·
                <button type="button" class="text-red-600 hover:underline" @click="filters.assigned_to = ''">Show everyone</button>
            </p>

            <p v-if="assignError" class="mb-3 text-sm text-red-600">{{ assignError }} <button type="button" class="underline" @click="assignError = ''">OK</button></p>

            <!-- Five active columns side by side at desktop width; completed requests live under Completed. -->
            <div ref="boardEl" class="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
                <section
                    v-for="column in columns"
                    :key="column.status.id"
                    class="min-w-0 rounded-lg border bg-gray-50 p-2.5 transition"
                    :class="dropTarget === `status-${column.status.id}` ? 'border-red-400 ring-2 ring-red-200' : 'border-gray-200'"
                    @dragover.prevent="actions.canMoveTo(dragging, column.status) && (dropTarget = `status-${column.status.id}`)"
                    @dragleave.self="dropTarget === `status-${column.status.id}` && (dropTarget = null)"
                    @drop.prevent="onDropOnColumn(column.status)"
                >
                    <h2 class="mb-0.5 flex items-center justify-between gap-2 text-sm font-semibold uppercase text-gray-600">
                        <span class="flex min-w-0 items-center gap-2 leading-tight">
                            <span class="inline-block h-2.5 w-2.5 shrink-0 rounded-full" :class="requestStatusDotClass(column.status)" />
                            <span>{{ column.status.name }}</span>
                        </span>
                        <span :key="column.count" class="rounded bg-gray-200 px-2 py-0.5 text-xs" :class="animateCounts && 'count-bump'">{{ column.count }}</span>
                    </h2>
                    <p class="mb-2.5 text-xs text-gray-400">
                        {{ COLUMN_HINTS[column.status.id] }}<template v-if="column.total > column.tasks.length"> · first {{ column.tasks.length }} shown</template>
                    </p>

                    <p v-if="column.tasks.length === 0" class="py-2 text-center text-xs text-gray-400">No requests.</p>

                    <div class="space-y-2.5">
                        <RequestCard
                            v-for="task in column.tasks"
                            :key="task.id"
                            :task="task"
                            :actions="actions.actionsFor(task)"
                            :draggable-hint="draggable"
                            :data-flip-id="task.id"
                            :data-flip-column="column.status.id"
                            :class="[draggable ? 'active:cursor-grabbing' : '', dragging?.id === task.id ? 'opacity-50 ring-2 ring-red-300' : '']"
                            :draggable="draggable"
                            @dragstart="onDragStart($event, task)"
                            @dragend="onDragEnd"
                        />
                    </div>
                </section>
            </div>
        </template>

        <RequestDialogs :actions="actions" />
    </AppLayout>
</template>

<style scoped>
/* A card that just arrived on the board. */
.flip-new {
    animation: flip-new 900ms cubic-bezier(.2, .8, .2, 1);
}

@keyframes flip-new {
    0% { opacity: 0; transform: translateY(-12px) scale(.92); box-shadow: 0 0 0 0 rgba(217, 33, 40, .5); }
    45% { opacity: 1; transform: translateY(0) scale(1.03); box-shadow: 0 0 0 6px rgba(217, 33, 40, .25); }
    100% { transform: none; box-shadow: 0 1px 2px rgba(0, 0, 0, .05); }
}

/* A card that changed column or was edited: a brief glow. */
.flip-moved {
    animation: flip-moved 1400ms ease-out;
}

@keyframes flip-moved {
    0%, 30% { box-shadow: 0 0 0 4px rgba(217, 33, 40, .35); border-color: rgb(252 165 165); }
    100% { box-shadow: 0 1px 2px rgba(0, 0, 0, .05); }
}

.count-bump {
    animation: count-bump 600ms cubic-bezier(.2, .8, .2, 1);
}

@keyframes count-bump {
    0% { transform: scale(1); }
    35% { transform: scale(1.45); }
    100% { transform: scale(1); }
}

.live-event {
    animation: live-event 4s ease-out forwards;
}

@keyframes live-event {
    0% { opacity: 0; transform: translateY(4px); }
    10%, 75% { opacity: 1; transform: none; }
    100% { opacity: .5; }
}

@media (prefers-reduced-motion: reduce) {
    .flip-new, .flip-moved, .count-bump, .live-event { animation: none; }
}
</style>
