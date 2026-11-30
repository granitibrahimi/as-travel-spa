<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { RouterLink } from 'vue-router';
import Loader from '../../components/Loader.vue';
import StatCard from '../../components/StatCard.vue';
import RequestCard from '../Requests/RequestCard.vue';
import RequestDialogs from '../Requests/RequestDialogs.vue';
import { requestStatusDotClass } from '../Requests/statusClass.js';
import { useRequestActions } from '../../composables/useRequestActions.js';
import api from '../../helpers/api';
import { money } from '../../helpers/money';
import { routeUrl } from '../../helpers/route.js';
import { useAuthStore } from '../../stores/auth';

const REFRESH_MS = 60_000;

// The line under each column title (keys from the API).
const COLUMN_HINTS = {
    new: 'Not taken yet, plus your new ones',
    in_conversation: 'Collecting details, preparing an offer',
    offer_sent: 'Customer is deciding',
    booking_pending: 'Accepted: securing, payment, confirmation',
    reservation_support: 'Help with a confirmed booking',
};

const auth = useAuthStore();
const loading = ref(true);
const error = ref(null);
const metrics = ref(null);

async function load({ quiet = false } = {}) {
    if (! quiet) {
        loading.value = true;
    }
    error.value = null;

    try {
        const { data } = await api.get('/dashboards/crm');
        metrics.value = data.data;
    } catch {
        if (! quiet) {
            error.value = 'Could not load your dashboard right now.';
        }
    } finally {
        loading.value = false;
    }
}

// The requests card and board only for users who work on requests.
const worksOnRequests = computed(() => auth.canAny(['simpleTasks.receive', 'simpleTasks.list', 'simpleTasks.listAll']));
const requests = computed(() => (worksOnRequests.value ? metrics.value?.requests ?? null : null));
// The user's own active requests (unassigned New ones belong to everyone).
const activeCount = computed(() => (requests.value?.columns ?? [])
    .reduce((sum, column) => sum + column.tasks.filter((task) => task.assigned_to).length, 0));
const followUps = computed(() => requests.value?.follow_ups ?? { overdue: 0, today: 0, replies: 0 });

const actions = useRequestActions({ onSaved: () => load({ quiet: true }) });

// Quiet refresh while the tab is visible, so newly assigned requests show up.
let timer = null;

onMounted(() => {
    load();
    if (worksOnRequests.value) {
        actions.loadOptions();
    }
    timer = setInterval(() => {
        if (document.visibilityState === 'visible' && ! Object.values(actions.dialogs).some(Boolean)) {
            load({ quiet: true });
        }
    }, REFRESH_MS);
});

onBeforeUnmount(() => clearInterval(timer));
</script>

<template>
    <div class="space-y-6">
        <Loader v-if="loading" message="Loading your dashboard"/>

        <p v-else-if="error" class="rounded border border-red-200 bg-red-50 p-4 text-sm text-red-700">
            {{ error }}
        </p>

        <template v-else-if="metrics">
            <div class="grid grid-cols-1 gap-4" :class="requests ? 'sm:grid-cols-2 lg:grid-cols-4' : 'sm:grid-cols-2'">
                <StatCard
                    accent
                    label="Cash on hand to hand over"
                    :value="money(metrics.cash_on_hand)"
                    sub="Undeposited cash you have collected"
                />
                <StatCard
                    label="Invoices today"
                    :value="metrics.invoices.count"
                    :sub="money(metrics.invoices.amount)"
                />
                <StatCard
                    v-if="requests"
                    label="Requests today"
                    :value="requests?.today_count ?? 0"
                    :sub="`${activeCount} active on your board`"
                />
                <RouterLink
                    v-if="requests"
                    :to="routeUrl('simpleTasks.followUps')"
                    class="block rounded-lg border bg-white p-4 shadow-sm hover:border-red-300"
                    :class="followUps.overdue ? 'border-red-300' : 'border-gray-200'"
                >
                    <span class="block text-sm text-gray-500">My follow-ups</span>
                    <span class="mt-1 flex items-baseline gap-3">
                        <span class="text-2xl font-semibold" :class="followUps.overdue ? 'text-red-600' : 'text-gray-300'">{{ followUps.overdue }}</span>
                        <span class="text-xs text-gray-500">overdue</span>
                        <span class="text-2xl font-semibold" :class="followUps.today ? 'text-amber-600' : 'text-gray-300'">{{ followUps.today }}</span>
                        <span class="text-xs text-gray-500">today</span>
                    </span>
                    <span class="block text-xs text-gray-400">{{ followUps.replies }} customer {{ followUps.replies === 1 ? 'reply' : 'replies' }} to review</span>
                </RouterLink>
            </div>

            <div v-if="requests" class="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
                <section
                    v-for="column in requests.columns"
                    :key="column.key"
                    class="min-w-0 rounded-lg border border-gray-200 bg-gray-50 p-2.5"
                >
                    <h2 class="mb-0.5 flex items-center justify-between gap-2 text-sm font-semibold uppercase text-gray-600">
                        <span class="flex min-w-0 items-center gap-2 leading-tight">
                            <span class="inline-block h-2.5 w-2.5 shrink-0 rounded-full" :class="requestStatusDotClass(column.status)" />
                            <span>{{ column.name }}</span>
                        </span>
                        <span class="rounded bg-gray-200 px-2 py-0.5 text-xs">{{ column.total }}</span>
                    </h2>
                    <p class="mb-2.5 text-xs text-gray-400">{{ COLUMN_HINTS[column.key] }}</p>

                    <p v-if="column.tasks.length === 0" class="py-2 text-center text-xs text-gray-400">No requests.</p>

                    <div class="space-y-2.5">
                        <RequestCard v-for="task in column.tasks" :key="task.id" :task="task" :actions="actions.actionsFor(task)" />
                    </div>
                </section>
            </div>
        </template>

        <RequestDialogs v-if="worksOnRequests" :actions="actions" />
    </div>
</template>
