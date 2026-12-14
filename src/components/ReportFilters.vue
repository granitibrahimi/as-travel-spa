<script setup>
/**
 * Shared filter bar for the statistics reports: an ISO date range plus an
 * optional parent-destination scope and, with `showAgent`, an agent (invoice user). Emits `apply` with the filter params
 * (undefined for blanks) — once on mount with the defaults, then on each click.
 */
import { onMounted, ref } from 'vue';
import Button from './Button.vue';
import DateInput from './Form/DateInput.vue';
import AsyncSelect from './Form/AsyncSelect.vue';
import { todayApiDate } from '../helpers/date';
import { getParentDestinationsAutosuggestEndpoint, getUsersAutosuggestEndpoint } from '../helpers/api.js';


const props = defineProps({
    showDestination: { type: Boolean, default: true },
    showAgent: { type: Boolean, default: false },
    monthsBack: { type: Number, default: 12 },
    loading: { type: Boolean, default: false },
});

const emit = defineEmits(['apply']);

function apiMonthsAgo(months) {
    const date = new Date();
    date.setMonth(date.getMonth() - months, 1);
    const pad = (n) => String(n).padStart(2, '0');

    return `${pad(date.getDate())}.${pad(date.getMonth() + 1)}.${date.getFullYear()}`;
}

const from = ref(apiMonthsAgo(props.monthsBack));
const to = ref(todayApiDate());
const parentDestinationId = ref(null);
const userId = ref(null);

function apply() {
    emit('apply', {
        from: from.value || undefined,
        to: to.value || undefined,
        parent_destination_id: parentDestinationId.value || undefined,
        ...(props.showAgent ? { user_id: userId.value || undefined } : {}),
    });
}

onMounted(apply);
</script>

<template>
    <div class="flex flex-wrap items-end gap-3">
        <DateInput v-model="from" label="From" />
        <DateInput v-model="to" label="To" />
        <AsyncSelect
            v-if="showDestination"
            v-model="parentDestinationId"
            :url="getParentDestinationsAutosuggestEndpoint()"
            label="Parent Destination"
            placeholder="All destinations"
            class="min-w-[200px]"
        />
        <AsyncSelect
            v-if="showAgent"
            v-model="userId"
            :url="getUsersAutosuggestEndpoint()"
            label="Agent"
            placeholder="All agents"
            class="min-w-[200px]"
        />
        <Button type="button" variant="primary" :loading="loading" @click="apply">Apply</Button>
    </div>
</template>
