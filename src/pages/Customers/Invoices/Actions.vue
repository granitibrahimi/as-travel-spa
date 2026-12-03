<script setup>
import { computed, ref } from 'vue';
import { RouterLink, useRouter } from 'vue-router';
import api from '../../../helpers/api';
import { castMutation, castResource } from '../../../types/responses.js';
import { routeUrl } from '../../../helpers/route.js';
import { openFileInNewTab } from '../../../helpers/download';
import { money } from '../../../helpers/money';
import { useAuthStore } from '../../../stores/auth';
import ActionsOverlay from '../../../components/ActionsOverlay.vue';
import ConfirmDialog from '../../../components/ConfirmDialog.vue';
import SendEmailModal from './SendEmailModal.vue';
import PaymentLinkModal from './PaymentLinkModal.vue';

// Reusable customer-invoice actions side overlay. Actions are defined here (not
// served by the API) and shown only when the user holds the action's
// permission — mirrors the legacy invoice aside. Used by Index.vue and Show.vue.
//
// Each action is backed by a real api/v1 endpoint + SPA route. Legacy aside
// actions still without an api/v1 endpoint (Print, Print with products, Send
// E-Mail, Generate Payment Link, Add document, Create Credit Note, Edit) are
// wired incrementally as the platform exposes them — we don't call platform
// web routes from here.
const props = defineProps({
    // The invoice whose actions are shown (null = nothing selected). Accepts
    // both the list summary row and the detail payload.
    invoice: { type: Object, default: null },
    show: { type: Boolean, default: false },
    // Hide the "View" link (e.g. when already on the show page).
    showViewAction: { type: Boolean, default: true },
    // Offer "Add document" — only the show page hosts the upload modal, so the
    // list view (Index.vue) leaves this off.
    showAddDocument: { type: Boolean, default: false },
});

const emit = defineEmits(['close', 'deleted', 'addDocument']);

const auth = useAuthStore();
const router = useRouter();

// The detail payload nests the customer as an object ({ id, name }); the list
// summary sends only the customer name string. Reconcile needs the id.
const customerId = computed(() => {
    const customer = props.invoice?.customer;
    return customer && typeof customer === 'object' ? customer.id : null;
});

const customerName = computed(() => {
    const customer = props.invoice?.customer;
    return typeof customer === 'object' ? customer?.name : customer;
});

const allowed = (action) => (action.canAny ? auth.canAny(action.canAny) : auth.can(action.can));

const hasDebt = (invoice) => invoice.has_debt ?? Number(invoice.debt) > 0;

// Grouped, permission-filtered actions. Each item is a link (`to`) or an
// external link (`href`). Empty groups are dropped.
const groups = computed(() => {
    const invoice = props.invoice;

    if (!invoice) {
        return [];
    }

    const result = [];

    const documents = [
        { label: 'Print', action: () => openFileInNewTab(`/customers/invoices/${invoice.id}/print`), can: 'customerInvoices.print' },
        { label: 'Print with products', action: () => openFileInNewTab(`/customers/invoices/${invoice.id}/print-products`), can: 'customerInvoices.printProducts' },
        { label: 'Send E-Mail', action: () => (emailOpen.value = true), can: 'customerInvoices.sendEmail' },
        ...(props.showAddDocument
            ? [{ label: 'Add document', action: () => emit('addDocument'), can: 'invoiceDocuments.manageDocuments' }]
            : []),
        // Payment link only makes sense while there's an outstanding debt.
        // The show payload exposes `has_debt`; the list row only sends the
        // numeric `debt`, so fall back to that.
        ...(hasDebt(invoice)
            ? [{ label: 'Generate Payment Link', action: () => (paymentLinkOpen.value = true), can: 'onlinePayments.generate' }]
            : []),
    ].filter(allowed);

    if (documents.length) {
        result.push({ label: null, items: documents });
    }

    const pages = [
        ...(props.showViewAction
            ? [{ label: 'View', to: routeUrl('customerInvoices.show', invoice.id), canAny: ['customerInvoices.show', 'customerInvoices.showOwn', 'customerInvoices.viewAllWithoutAQP'] }]
            : []),
        ...(customerId.value
            ? [{ label: 'Reconcile', to: routeUrl('customers.reconcile', customerId.value), can: 'customers.reconcile' }]
            : []),
        { label: 'Journal', to: `/finance/account-transactions/journal/customer-invoice/${invoice.id}`, can: 'accountTransactions.journal' },
        { label: 'Edit', to: routeUrl('customerInvoices.edit', invoice.id), canAny: ['customerInvoices.edit', 'customerInvoices.editOwnWithinTheDay'] },
        { label: 'Split Invoice', action: () => openSplit(invoice), can: 'customerInvoices.split' },
    ].filter(allowed);

    if (pages.length) {
        result.push({ label: 'Pages', items: pages });
    }

    const changes = [
        { label: 'Change Customer', to: routeUrl('customerInvoices.changeCustomer', invoice.id), can: 'customerInvoices.changeCustomer' },
        { label: 'Change Agent', to: routeUrl('customerInvoices.changeAgent', invoice.id), can: 'customerInvoices.changeAgent' },
        { label: 'Change Date', to: routeUrl('customerInvoices.changeDate', invoice.id), can: 'customerInvoices.changeDate' },
        { label: 'Change Due Date', to: routeUrl('customerInvoices.changeDueDate', invoice.id), can: 'customerInvoices.changeDueDate' },
        { label: 'Change Persons', to: routeUrl('customerInvoices.changePersons', invoice.id), can: 'customerInvoices.changePersons' },
    ].filter(allowed);

    if (changes.length) {
        result.push({ label: 'Change', items: changes });
    }

    // Ungrouped: mutations + destructive actions.
    const other = [];

    if (auth.can('customerInvoices.createCreditNote')) {
        other.push({ label: 'Create Credit Note', action: () => createCreditNote(invoice) });
    }

    if (auth.canAny(['customerInvoices.delete', 'customerInvoices.deleteOwnWithinTheDay'])) {
        other.push({ label: 'Delete', danger: true, action: () => openDelete(invoice) });
    }

    if (other.length) {
        result.push({ label: null, items: other });
    }

    return result;
});

// Modal open states.
const emailOpen = ref(false);
const paymentLinkOpen = ref(false);

// Create a credit note from this invoice, then navigate to the new credit note.
async function createCreditNote(invoice) {
    const { data } = await api.post(`/customers/invoices/${invoice.id}/credit-note`);
    emit('close');
    router.push(routeUrl('customerCreditNotes.show', castMutation(data).id));
}

// Split: an invoice with linked transactions (payments, reconciliations with
// credit notes / journals, its own credit notes) can't be split — the API
// refuses it — so say so up front, listing them, instead of opening the page.
// The list row lacks the links, so the invoice is fetched fresh.
const splitBlockedBy = ref(null);
const checkingSplit = ref(false);

async function openSplit(invoice) {
    if (checkingSplit.value) {
        return;
    }

    checkingSplit.value = true;

    try {
        const { data } = await api.get(`/customers/invoices/${invoice.id}`);
        const fresh = castResource(data);
        const linked = [
            ...(fresh.connected ?? []).map((link) => ({ key: `link-${link.id}`, label: `${link.type?.name ?? 'Transaction'} ${link.reference ?? ''}`.trim(), amount: link.amount })),
            ...(fresh.credit_notes ?? []).map((creditNote) => ({ key: `cn-${creditNote.id}`, label: `Credit Note ${creditNote.gen_id}`, amount: creditNote.amount })),
        ];

        if (linked.length || Number(fresh.paid_amount) !== 0) {
            splitBlockedBy.value = { invoice: fresh, linked };
            return;
        }

        emit('close');
        router.push(routeUrl('customerInvoices.split', invoice.id));
    } finally {
        checkingSplit.value = false;
    }
}

function closeSplitBlocked(openInvoice) {
    const invoice = splitBlockedBy.value?.invoice;
    splitBlockedBy.value = null;

    if (openInvoice && invoice) {
        emit('close');
        router.push(routeUrl('customerInvoices.show', invoice.id));
    }
}

// Local delete flow (confirm dialog → API). The parent decides what happens
// after (the list refetches, the show page navigates away) via `deleted`.
const toDelete = ref(null);
const deleting = ref(false);
// What has to be deleted / unlinked first, in order (from the API), shown in
// the dialog before confirming. null while loading.
const deleteSteps = ref(null);
const deleteMessage = ref('');

// Where each blocking step's transaction opens.
const STEP_ROUTES = {
    customer_credit_note: 'customerCreditNotes.show',
    customer_payment: 'customerPayments.show',
    customer_reconciliation: 'customerReconciliations.show',
    supplier_payment: 'supplierPayments.show',
    supplier_reconciliation: 'supplierReconciliations.show',
    aqp_invoice: 'aqpInvoices.show',
};

const stepLink = (step) => (step.id && STEP_ROUTES[step.type] ? routeUrl(STEP_ROUTES[step.type], step.id) : null);

async function openDelete(invoice) {
    toDelete.value = invoice;
    deleteSteps.value = null;
    deleteMessage.value = '';

    try {
        const { data } = await api.get(`/customers/invoices/${invoice.id}/delete-blockers`);
        deleteSteps.value = castResource(data)?.steps ?? [];
    } catch {
        // The delete itself still checks and explains (424).
        deleteSteps.value = [];
    }
}

function cancelDelete() {
    toDelete.value = null;
    deleteSteps.value = null;
    deleteMessage.value = '';
}

async function confirmDelete() {
    if (deleting.value || !toDelete.value) {
        return;
    }

    deleting.value = true;

    try {
        const removed = toDelete.value;
        await api.delete(`/customers/invoices/${removed.id}`);
        cancelDelete();
        emit('deleted', removed);
        emit('close');
    } catch (error) {
        if (error.response?.status === 424) {
            deleteSteps.value = error.response.data?.data?.steps ?? [];
            deleteMessage.value = error.response.data?.message ?? 'This invoice cannot be deleted yet.';
        } else {
            throw error;
        }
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
        :title="invoice ? `Invoice ${invoice.gen_id}` : ''"
        :subtitle="invoice ? `${customerName ?? ''} · ${invoice.on_date ?? ''}` : ''"
        @close="emit('close')"
    >
        <div v-if="invoice" class="space-y-5">
            <div v-for="(group, i) in groups" :key="i">
                <p v-if="group.label" class="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-400">{{ group.label }}</p>
                <div class="space-y-1.5">
                    <template v-for="action in group.items" :key="action.label">
                        <a v-if="action.href" :href="action.href" target="_blank" rel="noopener" :class="linkClass">
                            {{ action.label }} <span class="text-gray-400">↗</span>
                        </a>
                        <button v-else-if="action.action" type="button" :class="action.danger ? dangerClass : linkClass + ' text-left'" @click="action.action">
                            {{ action.label }}
                        </button>
                        <RouterLink v-else :to="action.to" :class="linkClass" @click="emit('close')">
                            {{ action.label }}
                        </RouterLink>
                    </template>
                </div>
            </div>

            <p v-if="groups.length === 0" class="text-sm text-gray-400">No actions available.</p>
        </div>
    </ActionsOverlay>

    <ConfirmDialog
        :show="Boolean(toDelete)"
        :title="deleteSteps?.length ? 'Invoice cannot be deleted yet' : 'Delete invoice?'"
        :message="toDelete && ! deleteSteps?.length && ! deleteMessage ? `Invoice ${toDelete.gen_id} will be permanently deleted.` : ''"
        confirm-label="Yes, delete"
        confirm-variant="danger"
        :confirm-disabled="deleteSteps === null || deleteSteps.length > 0"
        :processing="deleting"
        @confirm="confirmDelete"
        @cancel="cancelDelete"
    >
        <div class="mt-3">
        <p v-if="deleteSteps === null" class="text-sm text-gray-500">Checking what is linked to this invoice…</p>
        <div v-else-if="deleteSteps.length" class="text-sm text-gray-700">
            <p class="mb-2">Do these first, in this order, then delete the invoice:</p>
            <ol class="list-decimal space-y-1.5 pl-5">
                <li v-for="(step, index) in deleteSteps" :key="index">
                    <RouterLink v-if="stepLink(step)" :to="stepLink(step)" class="text-red-600 hover:underline" @click="cancelDelete(); emit('close')">{{ step.text }}</RouterLink>
                    <span v-else>{{ step.text }}</span>
                </li>
            </ol>
        </div>
        <p v-else-if="deleteMessage" class="whitespace-pre-line text-sm text-red-700">{{ deleteMessage }}</p>
        </div>
    </ConfirmDialog>

    <ConfirmDialog
        :show="Boolean(splitBlockedBy)"
        title="This invoice has linked transactions"
        message="It has linked payments, credit notes or other transactions, so it can't be split. Please unlink them first."
        :confirm-label="showViewAction ? 'Open invoice' : 'OK'"
        cancel-label="Close"
        @confirm="closeSplitBlocked(showViewAction)"
        @cancel="closeSplitBlocked(false)"
    >
        <ul v-if="splitBlockedBy?.linked.length" class="mt-3 max-h-48 space-y-1 overflow-y-auto rounded border border-gray-200 bg-gray-50 p-2 text-sm">
            <li v-for="item in splitBlockedBy.linked" :key="item.key" class="flex justify-between gap-4">
                <span class="text-gray-700">{{ item.label }}</span>
                <span class="tabular-nums text-gray-500">{{ money(item.amount) }}</span>
            </li>
        </ul>
    </ConfirmDialog>

    <SendEmailModal :invoice="invoice" :show="emailOpen" @close="emailOpen = false" @sent="emit('close')" />

    <PaymentLinkModal :invoice="invoice" :show="paymentLinkOpen" @close="paymentLinkOpen = false" />
</template>
