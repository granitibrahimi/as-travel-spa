<script setup>
import { computed, onMounted, ref } from 'vue';
import { RouterLink } from 'vue-router';
import api from '../../helpers/api';
import { routeUrl } from '../../helpers/route.js';
import { castPaginated } from '../../types/responses.js';
import { useAuthStore } from '../../stores/auth';
import { useListFilters } from '../../composables/useListFilters.js';
import { useLiveFilters } from '../../composables/useLiveFilters.js';
import { useRequestActions } from '../../composables/useRequestActions.js';
import AppLayout from '../../layouts/AppLayout.vue';
import FullWidthBox from '../../components/FullWidthBox.vue';
import DropdownMenu from '../../components/DropdownMenu.vue';
import ApiPagination from '../../components/ApiPagination.vue';
import InputText from '../../components/Form/InputText.vue';
import Select from '../../components/Form/Select.vue';
import DatePicker from '../../components/Form/DatePicker.vue';
import Loader from '../../components/Loader.vue';
import RequestDialogs from './RequestDialogs.vue';
import SourceIcon from './SourceIcon.vue';
import { requestStatusClass } from './statusClass.js';
import { LOST, OUTCOME_UNKNOWN, RESOLVED, WON, money } from './requestFlow.js';

/** Completed requests (Won, Lost, Resolved, Outcome unknown), most recently completed first. */
const auth = useAuthStore();

const { filters, applied, response: apiResponse, loading, apply, clear, goToPage, reload } = useListFilters(
    { q: '', status: 'finished', kind: '', assigned_to: '', date_from: '', date_to: '' },
    async (params, { signal }) => castPaginated((await api.get('/simple-tasks', { params, signal })).data),
);
useLiveFilters(filters, applied, apply);

const actions = useRequestActions({ onSaved: () => reload() });
onMounted(() => actions.loadOptions());

const tabs = [
    { value: 'finished', label: 'All' },
    { value: String(WON), label: 'Won' },
    { value: String(LOST), label: 'Lost' },
    { value: String(RESOLVED), label: 'Resolved' },
    { value: String(OUTCOME_UNKNOWN), label: 'Outcome unknown' },
];

const agentOptions = computed(() => (actions.options.value.agents ?? []).map((a) => ({ value: String(a.id), label: a.name })));
const kindOptions = computed(() => (actions.options.value.kinds ?? []).map((k) => ({ value: String(k.id), label: k.name })));

function detail(task) {
    const o = task.outcome ?? {};
    if (task.status.id === WON) {
        return [o.booking_reference, money(o.sale_value, o.sale_currency), o.confirmed_on ? `confirmed ${o.confirmed_on}` : null].filter(Boolean).join(' · ');
    }
    if (task.status.id === LOST) {
        return [o.lost_reason?.name, o.note].filter(Boolean).join(' · ');
    }
    if (task.status.id === OUTCOME_UNKNOWN) {
        return task.legacy_status ? `Was "${task.legacy_status}" on the old board` : '';
    }
    return o.note ?? '';
}
</script>

<template>
    <AppLayout title="Completed requests" fluid>
        <FullWidthBox title="Completed requests" :collapsible="false">
            <template #actions>
                <RouterLink v-if="auth.can('simpleTasks.dashboard')" :to="routeUrl('simpleTasks.dashboard')" class="rounded border border-gray-300 bg-white px-3 py-1 text-sm hover:bg-gray-50">Board</RouterLink>
            </template>

            <div class="mb-3 flex flex-wrap gap-1">
                <button
                    v-for="tab in tabs"
                    :key="tab.value"
                    type="button"
                    class="rounded-full border px-3 py-1 text-sm"
                    :class="filters.status === tab.value ? 'border-red-500 bg-red-50 font-medium text-red-700' : 'border-gray-300 hover:bg-gray-50'"
                    @click="filters.status = tab.value"
                >{{ tab.label }}</button>
            </div>

            <form class="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6" @submit.prevent>
                <div class="sm:col-span-2"><InputText v-model="filters.q" type="search" label="Search" placeholder="Customer, phone, booking reference, destination" /></div>
                <Select v-model="filters.kind" label="Kind" :options="kindOptions" placeholder="All" />
                <Select v-if="auth.can('simpleTasks.listAll')" v-model="filters.assigned_to" label="Agent" :options="agentOptions" placeholder="All" />
                <DatePicker v-model="filters.date_from" label="Received from" />
                <DatePicker v-model="filters.date_to" label="Received to" />
            </form>

            <div class="overflow-x-auto">
                <table class="w-full border-collapse border border-gray-300 text-sm">
                    <thead>
                        <tr class="text-left text-xs uppercase text-gray-500">
                            <th class="border border-gray-300 px-2 py-2 text-center" style="width: 60px;">ID</th>
                            <th class="border border-gray-300 px-2 py-2">Customer</th>
                            <th class="border border-gray-300 px-2 py-2">Source</th>
                            <th class="border border-gray-300 px-2 py-2 text-center" style="width: 130px;">Outcome</th>
                            <th class="border border-gray-300 px-2 py-2">Details</th>
                            <th class="border border-gray-300 px-2 py-2">Owner</th>
                            <th class="border border-gray-300 px-2 py-2 whitespace-nowrap">Received</th>
                            <th class="border border-gray-300 px-2 py-2 whitespace-nowrap">Completed</th>
                            <th class="border border-gray-300 px-2 py-2 text-center" style="width: 60px;" />
                        </tr>
                    </thead>
                    <tbody>
                        <tr v-if="loading || ! apiResponse"><td colspan="9" class="border border-gray-300 px-2 py-2"><Loader /></td></tr>
                        <tr v-else-if="apiResponse.data.length === 0"><td colspan="9" class="border border-gray-300 px-2 py-4 text-center text-gray-400">No completed requests found.</td></tr>
                        <tr v-for="task in (loading ? [] : apiResponse?.data ?? [])" :key="task.id" class="hover:bg-gray-50">
                            <td class="border border-gray-300 px-2 py-2 text-center font-medium">{{ task.id }}</td>
                            <td class="border border-gray-300 px-2 py-2">
                                <RouterLink :to="routeUrl('simpleTasks.show', task.id)" class="font-medium text-red-600 hover:underline">{{ task.customer_name }}</RouterLink>
                                <span v-if="task.kind?.id === 2" class="ml-2 rounded bg-cyan-50 px-1.5 py-0.5 text-[11px] text-cyan-800">Support</span>
                                <span v-if="task.spam" class="ml-2 rounded bg-orange-100 px-1.5 py-0.5 text-[11px] text-orange-700">Spam</span>
                            </td>
                            <td class="border border-gray-300 px-2 py-2"><span class="inline-flex items-center gap-2"><SourceIcon :source="task.source" badge />{{ task.source.name }}</span></td>
                            <td class="border border-gray-300 px-2 py-2 text-center"><span class="rounded px-2 py-0.5 text-xs font-medium" :class="requestStatusClass(task.status)">{{ task.status.name }}</span></td>
                            <td class="border border-gray-300 px-2 py-2 text-gray-700">{{ detail(task) || '—' }}</td>
                            <td class="border border-gray-300 px-2 py-2">{{ task.assigned_to?.name ?? '—' }}</td>
                            <td class="border border-gray-300 px-2 py-2 whitespace-nowrap">{{ task.created_at }}</td>
                            <td class="border border-gray-300 px-2 py-2 whitespace-nowrap">{{ task.finished_at ?? '—' }}</td>
                            <td class="border border-gray-300 px-2 py-2 text-center"><DropdownMenu :items="actions.actionsFor(task)" /></td>
                        </tr>
                    </tbody>
                </table>
            </div>
            <ApiPagination v-if="apiResponse" :paginator="apiResponse.pagination" class="mt-4" @page="goToPage" />
            <div class="mt-2 text-right"><button type="button" class="text-xs text-gray-500 hover:underline" @click="clear">Clear filters</button></div>
        </FullWidthBox>

        <RequestDialogs :actions="actions" />
    </AppLayout>
</template>
