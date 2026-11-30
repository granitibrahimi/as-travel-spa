<script setup>
import { onMounted, ref } from 'vue';
import { RouterLink } from 'vue-router';
import api from '../../helpers/api';
import { routeUrl } from '../../helpers/route.js';
import { castPaginated } from '../../types/responses.js';
import { useListFilters } from '../../composables/useListFilters.js';
import { useLiveFilters } from '../../composables/useLiveFilters.js';
import { useRequestActions } from '../../composables/useRequestActions.js';
import AppLayout from '../../layouts/AppLayout.vue';
import FullWidthBox from '../../components/FullWidthBox.vue';
import ApiPagination from '../../components/ApiPagination.vue';
import Button from '../../components/Button.vue';
import InputText from '../../components/Form/InputText.vue';
import NiceCheckbox from '../../components/Form/NiceCheckbox.vue';
import Loader from '../../components/Loader.vue';
import RequestDialogs from './RequestDialogs.vue';
import SourceIcon from './SourceIcon.vue';
import { LOST, WON, money } from './requestFlow.js';

/**
 * Old requests closed on the previous board without an outcome. Review
 * them one by one: Won (a verified booking), Lost (documented as
 * unsuccessful), or Reopen (still needs work). Left as they are, they stay
 * searchable as Outcome unknown and out of the conversion.
 */
const { filters, applied, response: apiResponse, loading, apply, goToPage, reload } = useListFilters(
    { q: '', spam: false },
    async (params, { signal }) => castPaginated((await api.get('/simple-tasks/legacy-review', { params, signal })).data),
);
useLiveFilters(filters, applied, apply);

const actions = useRequestActions({ onSaved: () => reload() });
onMounted(() => actions.loadOptions());
const expanded = ref(null);
</script>

<template>
    <AppLayout title="Review old requests" fluid>
        <FullWidthBox title="Review old closed requests" :collapsible="false">
            <p class="mb-4 text-sm text-gray-600">
                These were closed on the old board, where "Closed" could mean an offer was sent, a booking, or nothing.
                Mark verified bookings as Won and documented unsuccessful inquiries as Lost. Reopen the ones that still need work.
                Anything left here stays searchable as <span class="font-medium">Outcome unknown</span> and is not counted in conversion.
            </p>
            <form class="mb-4 flex flex-wrap items-end gap-3" @submit.prevent>
                <div class="w-72"><InputText v-model="filters.q" type="search" label="Search" placeholder="Customer, phone or #id" /></div>
                <div class="pb-1"><NiceCheckbox v-model="filters.spam" label="Include spam" /></div>
            </form>

            <Loader v-if="loading || ! apiResponse" />
            <p v-else-if="apiResponse.data.length === 0" class="py-6 text-center text-sm text-gray-400">Nothing left to review.</p>
            <ul v-else class="divide-y divide-gray-200 rounded border border-gray-200">
                <li v-for="task in apiResponse.data" :key="task.id" class="p-3">
                    <div class="flex flex-wrap items-start justify-between gap-3">
                        <div class="min-w-0 flex-1">
                            <RouterLink :to="routeUrl('simpleTasks.show', task.id)" class="font-medium text-red-600 hover:underline">#{{ task.id }} · {{ task.customer_name }}</RouterLink>
                            <span class="ml-2 inline-flex items-center gap-1 text-xs text-gray-500"><SourceIcon :source="task.source" badge />{{ task.source.name }}</span>
                            <p class="text-xs text-gray-500">
                                Received {{ task.created_at }} · closed {{ task.finished_at ?? '—' }} by {{ task.finished_by?.name ?? '—' }} · owner {{ task.assigned_to?.name ?? '—' }} ·
                                {{ task.offers_count }} {{ task.offers_count === 1 ? 'offer' : 'offers' }}
                            </p>
                            <p class="mt-1 text-sm text-gray-700" :class="expanded === task.id ? 'whitespace-pre-line' : 'line-clamp-2'" @click="expanded = expanded === task.id ? null : task.id">{{ task.description }}</p>
                            <p v-if="task.suggested_invoice" class="mt-2 inline-block rounded border border-green-200 bg-green-50 px-2 py-1 text-xs text-green-800">
                                Likely booking: invoice {{ task.suggested_invoice.gen_id }} for {{ task.suggested_invoice.customer?.name }},
                                {{ money(task.suggested_invoice.amount) }} on {{ task.suggested_invoice.on_date }}{{ task.suggested_invoice.paid ? ', paid' : '' }}
                            </p>
                        </div>
                        <div class="flex shrink-0 gap-2">
                            <Button size="sm" variant="primary" @click="actions.complete(task, WON)">Won…</Button>
                            <Button size="sm" @click="actions.complete(task, LOST)">Lost…</Button>
                            <Button size="sm" @click="actions.dialogs.reopen = task">Reopen…</Button>
                        </div>
                    </div>
                </li>
            </ul>
            <ApiPagination v-if="apiResponse" :paginator="apiResponse.pagination" class="mt-4" @page="goToPage" />
        </FullWidthBox>

        <RequestDialogs :actions="actions" />
    </AppLayout>
</template>
