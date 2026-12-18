<script setup>
import { computed, ref } from 'vue';
import { RouterLink } from 'vue-router';
import api from '../../../helpers/api';
import { routeUrl } from '../../../helpers/route.js';
import { useAuthStore } from '../../../stores/auth';
import ActionsOverlay from '../../../components/ActionsOverlay.vue';
import ConfirmDialog from '../../../components/ConfirmDialog.vue';

// Reusable customer actions side overlay. Actions are defined here (not served
// by the API) and shown only when the user holds the action's permission —
// mirrors the platform CustomerActions service. Used by Index.vue and Show.vue.
const props = defineProps({
    // The customer whose actions are shown (null = nothing selected).
    customer: { type: Object, default: null },
    show: { type: Boolean, default: false },
    // Hide the "View" link (e.g. when already on the show page).
    showViewAction: { type: Boolean, default: true },
});

const emit = defineEmits(['close', 'deleted']);

const auth = useAuthStore();

// List payloads use `name`, the show payload uses `full_name`.
const name = computed(() => props.customer?.full_name ?? props.customer?.name ?? '');

// Grouped, permission-filtered actions. Each item is a link (`to`), an external
// link (`href`) or a local handler (`action`, e.g. delete). Empty groups drop.
// Only actions with a matching SPA route are wired up here; platform actions
// without a SPA page yet (Gift Card create, Edit) are intentionally omitted
// until those routes exist.
const groups = computed(() => {
    const customer = props.customer;

    if (!customer) {
        return [];
    }

    const result = [];

    // "Create"
    const creates = [
        { label: 'Pro Invoice', to: routeUrl('customerProInvoices.create', customer.id), can: 'customerProInvoices.create' },
        { label: 'Invoice', to: routeUrl('customerInvoices.create', customer.id), can: 'customerInvoices.create' },
        { label: 'Payment', to: routeUrl('customerPayments.create', customer.id), can: 'customerPayments.create' },
        { label: 'Financial Credit Note', to: routeUrl('customerGiftCards.create', customer.id), can: 'customerGiftCards.create' },
        { label: 'Reimbursement', to: routeUrl('customerRefunds.create', customer.id), can: 'customerRefunds.create' },
        { label: 'Lump Sum Invoice', to: routeUrl('customerLumpSumInvoices.create', customer.id), can: 'customerLumpSumInvoices.create' },
    ].filter((action) => auth.can(action.can));

    if (creates.length) {
        result.push({ label: 'Create', items: creates });
    }

    // "Pages"
    const pages = [
        ...(props.showViewAction ? [{ label: 'View', to: routeUrl('customers.show', customer.id), can: 'customers.show' }] : []),
        { label: 'Edit', to: routeUrl('customers.edit', customer.id), can: 'customers.edit' },
        { label: 'Statistics', to: routeUrl('customers.statistics', customer.id), can: 'customers.invoices' },
        { label: 'Statements', to: routeUrl('customers.statements', customer.id), can: 'customers.statements' },
        { label: 'Analytical Breakdown', to: routeUrl('customers.analyticalBreakdown', customer.id), can: 'customers.statements' },
        { label: 'Reconcile', to: routeUrl('customers.reconcile', customer.id), can: 'customers.reconcile' },
        // This customer is preselected as the old one (the one that gets deleted).
        { label: 'Merge', to: routeUrl('customers.merge', { old: customer.id }), can: 'customers.merge' },
    ].filter((action) => auth.can(action.can));

    if (pages.length) {
        result.push({ label: 'Pages', items: pages });
    }

    // Ungrouped: delete + external links.
    const other = [];

    if (auth.can('customers.delete')) {
        other.push({ label: 'Delete', danger: true, action: () => (toDelete.value = customer) });
    }

    // `qb_link` is built on the backend from `qb_id` (null when unsynced) —
    // same convention as Journals/Suppliers.
    if (customer.qb_link) {
        other.push({
            label: 'Open in QuickBooks',
            href: customer.qb_link,
            external: true,
        });
    }

    if (other.length) {
        result.push({ label: null, items: other });
    }

    return result;
});

// Local delete flow (confirm dialog → API). The parent decides what happens
// after (the list refetches, the show page navigates away) via `deleted`.
const toDelete = ref(null);
const deleting = ref(false);

async function confirmDelete() {
    if (deleting.value || ! toDelete.value) {
        return;
    }

    deleting.value = true;

    try {
        const removed = toDelete.value;
        await api.delete(`/customers/customers/${removed.id}`);
        toDelete.value = null;
        emit('deleted', removed);
        emit('close');
    } finally {
        deleting.value = false;
    }
}

const linkClass = 'block w-full rounded border border-gray-200 px-3 py-2 text-sm text-gray-700 hover:border-gray-300 hover:bg-gray-50';
const dangerClass = 'block w-full rounded border border-red-200 px-3 py-2 text-left text-sm text-red-600 hover:bg-red-50';
</script>

<template>
    <ActionsOverlay
        :show="show"
        :title="name"
        :subtitle="customer ? `#${customer.id} · ${customer.unique_id ?? ''}` : ''"
        @close="emit('close')"
    >
        <div v-if="customer" class="space-y-5">
            <div v-for="(group, i) in groups" :key="i">
                <p v-if="group.label" class="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-400">{{ group.label }}</p>
                <div class="space-y-1.5">
                    <template v-for="action in group.items" :key="action.label">
                        <a
                            v-if="action.href"
                            :href="action.href"
                            target="_blank"
                            rel="noopener"
                            :class="linkClass"
                        >
                            {{ action.label }} <span class="text-gray-400">↗</span>
                        </a>
                        <RouterLink v-else-if="action.to" :to="action.to" :class="linkClass">
                            {{ action.label }}
                        </RouterLink>
                        <button v-else type="button" :class="dangerClass" @click="action.action">
                            {{ action.label }}
                        </button>
                    </template>
                </div>
            </div>

            <p v-if="groups.length === 0" class="text-sm text-gray-400">No actions available.</p>
        </div>
    </ActionsOverlay>

    <ConfirmDialog
        :show="Boolean(toDelete)"
        title="Delete customer?"
        :message="toDelete ? `${name} will be permanently deleted.` : ''"
        confirm-label="Yes, delete"
        confirm-variant="danger"
        :processing="deleting"
        @confirm="confirmDelete"
        @cancel="toDelete = null"
    />
</template>
