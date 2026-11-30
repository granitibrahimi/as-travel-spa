<script setup>
import AddOfferDialog from './AddOfferDialog.vue';
import AcceptOfferDialog from './AcceptOfferDialog.vue';
import CompleteRequestDialog from './CompleteRequestDialog.vue';
import FollowUpDialog from './FollowUpDialog.vue';
import SupportRequestDialog from './SupportRequestDialog.vue';
import DeleteRequestDialog from './DeleteRequestDialog.vue';

/** The dialogs behind useRequestActions(): pass its return value as `actions`. */
const props = defineProps({
    actions: { type: Object, required: true },
});

const d = props.actions.dialogs;
const saved = (task) => props.actions.saved(task?.id);
</script>

<template>
    <AddOfferDialog :show="Boolean(d.offer)" :task="d.offer" :follow-up-on="actions.options.value.offer_follow_up_on" @saved="saved(d.offer)" @cancel="d.offer = null" />
    <AcceptOfferDialog :show="Boolean(d.accept)" :task="d.accept" @saved="saved(d.accept)" @cancel="d.accept = null" />
    <CompleteRequestDialog
        :show="Boolean(d.complete)"
        :task="d.complete"
        :outcome="d.completeOutcome"
        :lost-reasons="actions.options.value.lost_reasons ?? []"
        @saved="saved(d.complete)"
        @cancel="d.complete = null"
    />
    <FollowUpDialog :show="Boolean(d.followUp)" :task="d.followUp" :next-actions="actions.options.value.next_actions ?? []" @saved="saved(d.followUp)" @cancel="d.followUp = null" />
    <FollowUpDialog
        :show="Boolean(d.move)"
        mode="move"
        :task="d.move"
        :status="d.moveStatus"
        :next-actions="actions.options.value.next_actions ?? []"
        @saved="saved(d.move)"
        @cancel="d.move = null"
    />
    <FollowUpDialog
        :show="Boolean(d.reopen)"
        mode="reopen"
        :task="d.reopen"
        :statuses="actions.options.value.statuses ?? []"
        :next-actions="actions.options.value.next_actions ?? []"
        @saved="saved(d.reopen)"
        @cancel="d.reopen = null"
    />
    <SupportRequestDialog :show="Boolean(d.support)" :task="d.support" @cancel="d.support = null" />
    <DeleteRequestDialog :task="d.deleting" @close="d.deleting = null" @deleted="actions.deleted(d.deleting?.id)" />
</template>
