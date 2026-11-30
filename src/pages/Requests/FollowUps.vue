<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { RouterLink, useRoute, useRouter } from 'vue-router';
import api from '../../helpers/api';
import { routeUrl } from '../../helpers/route.js';
import { castResource } from '../../types/responses.js';
import { useAuthStore } from '../../stores/auth';
import { getEcho } from '../../helpers/echo';
import { useRequestActions } from '../../composables/useRequestActions.js';
import AppLayout from '../../layouts/AppLayout.vue';
import Select from '../../components/Form/Select.vue';
import Loader from '../../components/Loader.vue';
import RequestCard from './RequestCard.vue';
import RequestDialogs from './RequestDialogs.vue';

/**
 * My follow-ups: the signed-in agent's active sales and Reservation support
 * requests that need them today. Overdue first, then due today, then the
 * ones where the customer replied. Completed requests never show.
 */
const auth = useAuthStore();
const route = useRoute();
const router = useRouter();
const seesAll = computed(() => auth.can('simpleTasks.listAll'));

const data = ref(null);
const agent = ref(route.query.user_id ? Number(route.query.user_id) : null);

const actions = useRequestActions({ onSaved: () => load() });

async function load() {
    const { data: response } = await api.get('/simple-tasks/follow-ups', { params: { user_id: agent.value || undefined } });
    data.value = castResource(response);
}

watch(agent, (value) => {
    router.replace({ query: { ...route.query, user_id: value || undefined } });
    load();
});

const agentOptions = computed(() => (actions.options.value.agents ?? []).map((a) => ({ value: a.id, label: a.name })));

const sections = computed(() => [
    { key: 'overdue', title: 'Overdue', hint: 'No action for more than 24 hours, oldest first', tone: 'text-red-700', tasks: data.value?.overdue ?? [] },
    { key: 'today', title: 'Due today', hint: 'Next action due today', tone: 'text-amber-700', tasks: data.value?.today ?? [] },
    { key: 'replies', title: 'Customer replied', hint: 'Nothing due yet, but the customer wrote back', tone: 'text-blue-700', tasks: data.value?.replies ?? [] },
]);

// Refresh when any request changes (same channel as the board), and every minute.
let channel = null;
let timer = null;
let debounce = null;

onMounted(async () => {
    await Promise.all([load(), actions.loadOptions()]);
    const echo = getEcho();
    if (echo && auth.can('simpleTasks.dashboard')) {
        channel = echo.private('simple-tasks');
        channel.listen('.changed', () => {
            clearTimeout(debounce);
            debounce = setTimeout(() => {
                if (! Object.values(actions.dialogs).some(Boolean)) load();
            }, 500);
        });
    }
    timer = setInterval(() => {
        if (document.visibilityState === 'visible' && ! Object.values(actions.dialogs).some(Boolean)) load();
    }, 60_000);
});

onBeforeUnmount(() => {
    clearInterval(timer);
    clearTimeout(debounce);
    if (channel) {
        getEcho()?.leave('private-simple-tasks');
    }
});
</script>

<template>
    <AppLayout title="My follow-ups" fluid>
        <div class="mb-4 flex flex-wrap items-end justify-between gap-3">
            <div>
                <h1 class="text-lg font-semibold text-gray-900">{{ agent && seesAll ? `Follow-ups of ${agentOptions.find((a) => a.value === agent)?.label ?? ''}` : 'My follow-ups' }}</h1>
                <p class="text-sm text-gray-500">Active sales and support requests that need you today. Completed requests drop off.</p>
            </div>
            <div class="flex items-end gap-2">
                <div v-if="seesAll" class="w-56">
                    <Select v-model="agent" :options="agentOptions" placeholder="Me" />
                </div>
                <RouterLink v-if="auth.can('simpleTasks.dashboard')" :to="routeUrl('simpleTasks.dashboard')" class="rounded border border-gray-300 bg-white px-3 py-1.5 text-sm hover:bg-gray-50">Board</RouterLink>
            </div>
        </div>

        <Loader v-if="! data" />

        <template v-else>
            <p v-if="data.total === 0" class="rounded-lg border border-gray-200 bg-white p-8 text-center text-sm text-gray-500">
                Nothing due. A request comes back here when 24 hours pass without an action on it, or when the customer replies.
            </p>

            <section v-for="section in sections.filter((s) => s.tasks.length)" :key="section.key" class="mb-6">
                <h2 class="mb-1 flex items-center gap-2 text-sm font-semibold uppercase" :class="section.tone">
                    {{ section.title }}
                    <span class="rounded bg-gray-200 px-2 py-0.5 text-xs text-gray-700">{{ section.tasks.length }}</span>
                </h2>
                <p class="mb-3 text-xs text-gray-400">{{ section.hint }}</p>
                <div class="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
                    <RequestCard v-for="task in section.tasks" :key="task.id" :task="task" :actions="actions.actionsFor(task)" show-status />
                </div>
            </section>
        </template>

        <RequestDialogs :actions="actions" />
    </AppLayout>
</template>
