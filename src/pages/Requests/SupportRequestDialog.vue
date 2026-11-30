<script setup>
import { ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import api from '../../helpers/api';
import { routeUrl } from '../../helpers/route.js';
import { castMutation } from '../../types/responses.js';
import ConfirmDialog from '../../components/ConfirmDialog.vue';
import Textarea from '../../components/Form/Textarea.vue';
import DatePicker from '../../components/Form/DatePicker.vue';
import { fieldErrors, today } from './requestFlow.js';

/**
 * Open a Reservation support request (baggage, documents, date change,
 * cancellation) for a Won booking. The booking stays Won.
 */
const props = defineProps({
    show: { type: Boolean, default: false },
    task: { type: Object, default: null },
});

const emit = defineEmits(['cancel']);
const router = useRouter();

const description = ref('');
const dueOn = ref('');
const errors = ref({});
const processing = ref(false);

watch(() => props.show, (open) => {
    if (open) {
        description.value = '';
        dueOn.value = today();
        errors.value = {};
    }
});

async function save() {
    if (processing.value || ! description.value.trim()) {
        return;
    }
    processing.value = true;
    errors.value = {};
    try {
        const { data } = await api.post(`/simple-tasks/${props.task.id}/support`, { description: description.value.trim(), next_action_due_on: dueOn.value || null });
        emit('cancel');
        router.push(routeUrl('simpleTasks.show', castMutation(data).id));
    } catch (e) {
        if (e.response?.status !== 422 && e.response?.status !== 403) {
            throw e;
        }
        errors.value = fieldErrors(e);
    } finally {
        processing.value = false;
    }
}
</script>

<template>
    <ConfirmDialog
        :show="show"
        :title="task ? `Support for booking #${task.id}` : ''"
        :message="task ? `${task.customer_name}: a new request in Reservation support, linked to this booking. The booking stays Won.` : ''"
        confirm-label="Open support request"
        :processing="processing"
        :confirm-disabled="! description.trim()"
        @confirm="save"
        @cancel="emit('cancel')"
    >
        <div class="mt-4 space-y-3">
            <Textarea v-model="description" label="What does the customer need? *" :rows="4" placeholder="e.g. Change the return flight to 12.07" :error="errors.description" />
            <div class="sm:w-60"><DatePicker v-model="dueOn" label="Due on" /></div>
        </div>
    </ConfirmDialog>
</template>
