<script setup>
import {computed, onMounted, ref} from 'vue';
import {RouterLink, useRoute, useRouter} from 'vue-router';
import {money} from '../../../helpers/money';
import api from '../../../helpers/api';
import {castResource} from '../../../types/responses.js';
import {routeUrl} from '../../../helpers/route.js';
import {useAuthStore} from '../../../stores/auth';
import {useNotificationsStore} from '../../../stores/notifications.js';
import {useFormOptionsStore, toOptions} from '../../../stores/formOptions.js';
import {DOCUMENT_ENTITY, CUSTOMER_INVOICE_DOCUMENT_CATEGORIES} from '../../../config/documentEntities.js';
import AppLayout from '../../../layouts/AppLayout.vue';
import FullWidthBox from '../../../components/FullWidthBox.vue';
import Loader from '../../../components/Loader.vue';
import DocumentsBox from '../../../components/DocumentsBox.vue';
import UnlinkConfirmDialog from '../../../components/UnlinkConfirmDialog.vue';
import CustomerTransactionLinks from '../../../components/CustomerTransactionLinks.vue';
import InvoiceActions from './Actions.vue';
import CustomerDetails from "../../../components/CustomerDetails.vue";
import Select from '../../../components/Form/Select.vue';
import {hasDepartments} from '../../../helpers/customers.js';

const route = useRoute();
const router = useRouter();
const auth = useAuthStore();
// Type, Persons and SVC are only shown with this permission (the API still returns them).
const canSeeDetails = auth.can('customerInvoices.showWithDetails');
// Users who can hide names get a button next to each person's name that
// hides it on (or shows it again on) the customer's analytical breakdown.
const canHideNames = auth.can('customerInvoices.hideName');
const notifications = useNotificationsStore();
const formOptions = useFormOptionsStore();
const invoice = ref(null);
const actionsOpen = ref(false);
const documentsBox = ref(null);

// History of invoice emails sent for this invoice (see legacy "Sent emails").
const sentEmails = ref(null);
const emailBadgeClass = {
    sent: 'bg-gray-100 text-gray-600',
    opened: 'bg-green-100 text-green-700',
    bounced: 'bg-red-100 text-red-700',
};
const emailStatusLabel = { sent: 'Sent', opened: 'Opened', bounced: 'Bounced' };

const canManageDocuments = auth.can('invoiceDocuments.manageDocuments');
const documentTypeOptions = computed(() => toOptions(formOptions.customerInvoiceDocumentTypes));

// Agent / Date / Due Date, each editable via its change route (pencil button).
const changeLinks = computed(() => {
    if (!invoice.value) {
        return [];
    }

    return [
        {
            key: 'agent',
            label: 'Agent',
            value: invoice.value.user.id ?? '—',
            to: routeUrl('customerInvoices.changeAgent', invoice.value.id),
            can: 'customerInvoices.changeAgent'
        },
        {
            key: 'date',
            label: 'Date',
            value: invoice.value.on_date,
            to: routeUrl('customerInvoices.changeDate', invoice.value.id),
            can: 'customerInvoices.changeDate'
        },
        {
            key: 'dueDate',
            label: 'Due Date',
            value: invoice.value.due_date ?? '—',
            to: routeUrl('customerInvoices.changeDueDate', invoice.value.id),
            can: 'customerInvoices.changeDueDate'
        },
    ];
});

// Sum of the connected payments' amounts, shown in the table's total row.
const connectedTotal = computed(() =>
    (invoice.value?.connected ?? []).reduce((sum, link) => sum + (Number(link.amount) || 0), 0),
);

async function load() {
    const {data} = await api.get(`/customers/invoices/${route.params.id}`);
    invoice.value = castResource(data);

    if (showDepartment.value && canChangeDepartment) {
        loadDepartments();
    }
}

// AQP customers have departments; the invoice can be assigned to one of them.
// Users who may change it get a dropdown that saves as soon as it changes.
const showDepartment = computed(() => hasDepartments(invoice.value?.customer));
const canChangeDepartment = auth.can('customerInvoices.changeDepartment');
const departments = ref([]);
const savingDepartment = ref(false);
const departmentOptions = computed(() => departments.value.map((department) => ({value: department.id, label: department.name})));

async function loadDepartments() {
    const {data} = await api.get(`/customers/customers/${invoice.value.customer.id}/departments`);
    departments.value = castResource(data) ?? [];
}

async function changeDepartment(departmentId) {
    if (savingDepartment.value) {
        return;
    }

    savingDepartment.value = true;

    try {
        await api.put(`/customers/invoices/${invoice.value.id}/department`, {customer_department_id: departmentId});
        const department = departments.value.find((candidate) => candidate.id === departmentId);
        invoice.value.department = department ? {id: department.id, name: department.name} : null;
    } catch (e) {
        notifications.push({type: 'error', message: e.response?.data?.message ?? 'Could not change the department.'});
    } finally {
        savingDepartment.value = false;
    }
}

async function loadSentEmails() {
    const {data} = await api.get(`/customers/invoices/${route.params.id}/sent-emails`);
    sentEmails.value = (castResource(data)?.sent_emails ?? []);
}

onMounted(() => {
    load();
    loadSentEmails();
});

async function toggleHideName(person) {
    if (person._savingHideName) {
        return;
    }

    person._savingHideName = true;

    try {
        await api.put(`/customers/invoice-order-person/${person.id}/hide-name`, { hide_name: !person.hide_name });
        person.hide_name = !person.hide_name;
    } catch {
        notifications.push({ type: 'error', message: 'Could not change whether the name is hidden.' });
    } finally {
        person._savingHideName = false;
    }
}

// The credit notes created from this invoice (related_id), in the shape the
// shared links table renders; unlinking one detaches it from the invoice.
const relatedCreditNotes = computed(() => (invoice.value?.credit_notes ?? []).map((creditNote) => ({
    id: creditNote.id,
    kind: 'credit_note',
    type: { id: 2, name: 'Credit Note' },
    transaction_id: creditNote.id,
    reference: creditNote.gen_id,
    date: creditNote.on_date,
    amount: creditNote.amount,
    can_unlink: creditNote.can_unlink,
})));

const toUnlink = ref(null);
const unlinking = ref(false);

const unlinkMessage = computed(() => toUnlink.value?.kind === 'credit_note'
    ? `Credit note ${toUnlink.value.reference} will no longer be linked to this invoice. Its amount stays as it is.`
    : toUnlink.value
    ? `This reverses ${toUnlink.value.reference ?? toUnlink.value.transaction_id} from this invoice and restores its open amount.`
    : '');

async function confirmUnlink() {
    if (unlinking.value) {
        return;
    }

    unlinking.value = true;

    try {
        await api.delete(toUnlink.value.kind === 'credit_note'
            ? `/customers/credit-notes/${toUnlink.value.id}/related-invoice`
            : `/customers/transaction-links/${toUnlink.value.id}`);
        toUnlink.value = null;
        await load();
    } catch (error) {
        notifications.push({
            type: 'error',
            message: error.response?.data?.errors?.link?.[0] ?? 'Could not unlink this transaction.',
        });
    } finally {
        unlinking.value = false;
    }
}
</script>

<template>
    <AppLayout :title="invoice ? `Customer Invoice: ${invoice.gen_id}` : 'Customer Invoice'" fluid>
        <Loader v-if="! invoice"/>

        <template v-else>
            <div class="grid grid-cols-1 gap-6 lg:grid-cols-[2fr_3fr] mb-6">
                <CustomerDetails :customer="invoice.customer" />

                <FullWidthBox :title="invoice.gen_id" :collapsible="false">
                    <template #actions>
                        <button
                            type="button"
                            class="inline-flex h-8 w-8 items-center justify-center rounded border border-gray-300 bg-white text-gray-600 hover:bg-gray-50"
                            aria-label="Invoice actions"
                            @click="actionsOpen = true"
                        >
                            <svg class="h-4 w-4" fill="currentColor" viewBox="0 0 24 24">
                                <circle cx="12" cy="5" r="1.8"/>
                                <circle cx="12" cy="12" r="1.8"/>
                                <circle cx="12" cy="19" r="1.8"/>
                            </svg>
                        </button>
                    </template>

                    <div class="grid grid-cols-1">
                        <div class="space-y-6">
                            <table class="w-full border-collapse border border-gray-300 text-sm">
                                <thead>
                                <tr>
                                    <th class="border border-gray-300 bg-gray-50 px-3 py-2 text-center font-medium text-gray-600">
                                        Agent
                                    </th>
                                    <th class="border border-gray-300 bg-gray-50 px-3 py-2 text-center font-medium text-gray-600">
                                        Date
                                    </th>
                                    <th class="border border-gray-300 bg-gray-50 px-3 py-2 text-center font-medium text-gray-600">
                                        Due Date
                                    </th>
                                    <th v-if="showDepartment" class="border border-gray-300 bg-gray-50 px-3 py-2 text-center font-medium text-gray-600">
                                        Department
                                    </th>
                                    <th v-if="canSeeDetails" class="border border-gray-300 bg-gray-50 px-3 py-2 text-center font-medium text-gray-600">
                                        Type
                                    </th>
                                    <th v-if="canSeeDetails" class="border border-gray-300 bg-gray-50 px-3 py-2 text-center font-medium text-gray-600"
                                        title="Travellers counted for the employee bonus: ticket travellers (or hotel persons when there is no ticket), SVC above 0, each name once">
                                        Persons
                                    </th>
                                </tr>
                                </thead>
                                <tbody>
                                <tr>
                                    <td class="border border-gray-300 px-3 py-2 text-center">
                                        <RouterLink
                                            v-if="auth.can('customerInvoices.changeAgent')"
                                            :to="routeUrl('customerInvoices.changeAgent', invoice.id)"
                                            class="inline-flex items-center gap-1 rounded border border-gray-300 bg-gray-100 px-3 py-1 text-gray-700 hover:bg-gray-200"
                                        >
                                            <svg class="h-3.5 w-3.5" fill="none" stroke="currentColor" stroke-width="2"
                                                 viewBox="0 0 24 24">
                                                <path stroke-linecap="round" stroke-linejoin="round"
                                                      d="M16.862 4.487l1.687-1.688a1.875 1.875 0 112.652 2.652L10.582 16.07a4.5 4.5 0 01-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 011.13-1.897l8.932-8.931z"/>
                                            </svg>
                                            {{ invoice.user.name }}
                                        </RouterLink>
                                        <span v-else>{{ invoice.user.name }}</span>
                                    </td>

                                    <td class="border border-gray-300 px-3 py-2 text-center">
                                        <RouterLink
                                            v-if="auth.can('customerInvoices.changeDate')"
                                            :to="routeUrl('customerInvoices.changeDate', invoice.id)"
                                            class="inline-flex items-center gap-1 rounded border border-gray-300 bg-gray-100 px-3 py-1 text-gray-700 hover:bg-gray-200"
                                        >
                                            <svg class="h-3.5 w-3.5" fill="none" stroke="currentColor" stroke-width="2"
                                                 viewBox="0 0 24 24">
                                                <path stroke-linecap="round" stroke-linejoin="round"
                                                      d="M16.862 4.487l1.687-1.688a1.875 1.875 0 112.652 2.652L10.582 16.07a4.5 4.5 0 01-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 011.13-1.897l8.932-8.931z"/>
                                            </svg>
                                            {{ invoice.on_date }}
                                        </RouterLink>
                                        <span v-else>{{ invoice.on_date }}</span>
                                    </td>

                                    <td class="border border-gray-300 px-3 py-2 text-center">
                                        <RouterLink
                                            v-if="auth.can('customerInvoices.changeDueDate')"
                                            :to="routeUrl('customerInvoices.changeDueDate', invoice.id)"
                                            class="inline-flex items-center gap-1 rounded border border-gray-300 bg-gray-100 px-3 py-1 text-gray-700 hover:bg-gray-200"
                                        >
                                            <svg class="h-3.5 w-3.5" fill="none" stroke="currentColor" stroke-width="2"
                                                 viewBox="0 0 24 24">
                                                <path stroke-linecap="round" stroke-linejoin="round"
                                                      d="M16.862 4.487l1.687-1.688a1.875 1.875 0 112.652 2.652L10.582 16.07a4.5 4.5 0 01-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 011.13-1.897l8.932-8.931z"/>
                                            </svg>
                                            {{ invoice.due_date }}
                                        </RouterLink>
                                        <span v-else>{{ invoice.due_date }}</span>
                                    </td>

                                    <td v-if="showDepartment" class="border border-gray-300 px-3 py-2 text-center">
                                        <Select
                                            v-if="canChangeDepartment"
                                            :model-value="invoice.department?.id ?? null"
                                            :options="departmentOptions"
                                            placeholder="No department"
                                            :disabled="savingDepartment"
                                            aria-label="Department"
                                            class="min-w-[10rem] text-left"
                                            @update:model-value="changeDepartment"
                                        />
                                        <span v-else>{{ invoice.department?.name ?? '—' }}</span>
                                    </td>
                                    <td v-if="canSeeDetails" class="border border-gray-300 px-3 py-2 text-center">{{ invoice.type }}</td>
                                    <td v-if="canSeeDetails" class="border border-gray-300 px-3 py-2 text-center">
                                        <RouterLink
                                            v-if="auth.can('customerInvoices.changePersons')"
                                            :to="routeUrl('customerInvoices.changePersons', invoice.id)"
                                            class="inline-flex items-center gap-1 rounded border border-gray-300 bg-gray-100 px-3 py-1 text-gray-700 hover:bg-gray-200"
                                        >
                                            <svg class="h-3.5 w-3.5" fill="none" stroke="currentColor" stroke-width="2"
                                                 viewBox="0 0 24 24">
                                                <path stroke-linecap="round" stroke-linejoin="round"
                                                      d="M16.862 4.487l1.687-1.688a1.875 1.875 0 112.652 2.652L10.582 16.07a4.5 4.5 0 01-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 011.13-1.897l8.932-8.931z"/>
                                            </svg>
                                            {{ invoice.bonus_persons }}
                                        </RouterLink>
                                        <span v-else>{{ invoice.bonus_persons }}</span>
                                        <span v-if="invoice.bonus_persons_manual" class="ml-1 text-xs text-gray-500" title="Set by hand; editing the invoice's orders recounts it">(manual)</span>
                                    </td>

                                </tr>
                                </tbody>
                            </table>

                            <table class="w-full border-collapse border border-gray-300 text-sm">
                                <thead>
                                <tr>
                                    <th class="border border-gray-300 bg-gray-50 px-3 py-2 text-left font-medium text-gray-600">
                                        Invoice Total
                                    </th>
                                    <th v-if="canSeeDetails" class="border border-gray-300 bg-gray-50 px-3 py-2 text-left font-medium text-gray-600">
                                        SVC
                                    </th>
                                    <th class="border border-gray-300 bg-gray-50 px-3 py-2 text-left font-medium text-gray-600">
                                        Paid value
                                    </th>
                                    <th class="border border-gray-300 bg-gray-50 px-3 py-2 text-left font-medium text-gray-600">
                                        Debt
                                    </th>
                                </tr>
                                </thead>
                                <tbody>
                                <tr class="tabular-nums">
                                    <td class="border border-gray-300 px-3 py-2">{{ money(invoice.amount) }}</td>
                                    <td v-if="canSeeDetails" class="border border-gray-300 px-3 py-2">{{ money(invoice.total_svc) }}</td>
                                    <td class="border border-gray-300 px-3 py-2">{{ money(invoice.paid_amount) }}</td>
                                    <td class="border border-gray-300 px-3 py-2 font-bold"
                                        :class="invoice.has_debt ? 'text-amber-600' : 'text-green-600'">
                                        {{ money(invoice.debt) }}
                                    </td>
                                </tr>
                                </tbody>
                            </table>

                            <!-- Invoice email history — mirrors the legacy "Sent emails" modal. -->
                            <div v-if="sentEmails.length">
                                <h3 class="mb-2 text-sm font-semibold text-gray-700">Sent emails</h3>
                                <div class="overflow-x-auto">
                                    <table class="w-full border-collapse border border-gray-300 text-sm">
                                        <thead>
                                        <tr class="text-left text-xs uppercase text-gray-500">
                                            <th class="border border-gray-300 bg-gray-50 px-2 py-2">Type</th>
                                            <th class="border border-gray-300 bg-gray-50 px-2 py-2">To</th>
                                            <th class="border border-gray-300 bg-gray-50 px-2 py-2">Sent by</th>
                                            <th class="border border-gray-300 bg-gray-50 px-2 py-2">Status</th>
                                            <th class="border border-gray-300 bg-gray-50 px-2 py-2 whitespace-nowrap">Sent at</th>
                                        </tr>
                                        </thead>
                                        <tbody>
                                        <tr v-if="! sentEmails">
                                            <td colspan="6" class="border border-gray-300 px-2 py-3 text-center text-gray-400">Loading…</td>
                                        </tr>
                                        <tr v-else-if="sentEmails.length === 0">
                                            <td colspan="6" class="border border-gray-300 px-2 py-4 text-center text-gray-400">No emails have been sent for this invoice.</td>
                                        </tr>
                                        <tr v-for="email in sentEmails" :key="email.id" class="hover:bg-gray-50">
                                            <td class="border border-gray-300 px-2 py-2">{{ email.type }}</td>
                                            <td class="border border-gray-300 px-2 py-2 break-all">{{ email.to }}</td>
                                            <td class="border border-gray-300 px-2 py-2 text-gray-600">{{ email.user ?? '—' }}</td>
                                            <td class="border border-gray-300 px-2 py-2">
                                                <span class="inline-block rounded px-2 py-0.5 text-xs font-medium" :class="emailBadgeClass[email.status]">
                                                    {{ emailStatusLabel[email.status] }}
                                                </span>
                                                <div v-if="email.bounce_reason" class="mt-1 text-xs text-gray-400">{{ email.bounce_reason }}</div>
                                            </td>
                                            <td class="border border-gray-300 px-2 py-2 whitespace-nowrap">{{ email.sent_at }}</td>
                                        </tr>
                                        </tbody>
                                    </table>
                                </div>
                            </div>
                        </div>
                    </div>
                </FullWidthBox>
            </div>

            <FullWidthBox v-if="invoice.orders.length" :title="`Items: (${invoice.orders.length})`" :collapsible="false" class="mb-6">
                <div class="space-y-4">
                    <div v-for="order in invoice.orders" :key="order.id"
                         class="rounded-lg border border-gray-200 bg-gray-50 p-4">
                        <div class="grid grid-cols-1 gap-6 lg:grid-cols-12">
                            <table class="w-full self-start border-collapse bg-white text-sm lg:col-span-4">
                                <tbody>
                                <tr class="border border-gray-200">
                                    <td class="px-3 py-2"><span class="text-gray-500">Vendor:</span> <span
                                        class="font-semibold">{{ order.supplier?.name ?? '—' }}</span></td>
                                </tr>
                                <tr class="border border-gray-200">
                                    <td class="px-3 py-2"><span class="text-gray-500">Product:</span> <span
                                        class="font-semibold">{{ order.product?.name ?? '—' }}</span></td>
                                </tr>
                                <tr class="border border-gray-200">
                                    <td class="px-3 py-2"><span class="text-gray-500">Destination:</span> <span
                                        class="font-semibold">{{ order.destination?.name ?? '—' }}</span></td>
                                </tr>
                                <tr class="border border-gray-200">
                                    <td class="px-3 py-2"><span class="text-gray-500">Date:</span> <span
                                        class="font-semibold">{{ order.from_date }}<template
                                        v-if="order.to_date"> - {{ order.to_date }}</template></span></td>
                                </tr>
                                <tr class="border border-gray-200">
                                    <td class="px-3 py-2"><span class="text-gray-500">Extra comments:</span> <span
                                        class="font-semibold">{{ order.extra_info ?? '—' }}</span></td>
                                </tr>
                                </tbody>
                            </table>

                            <div class="overflow-x-auto lg:col-span-8">
                                <table class="w-full border-collapse border border-gray-300 bg-white text-sm">
                                    <thead>
                                    <tr class="text-left text-gray-600">
                                        <th class="border border-gray-300 bg-gray-50 px-3 py-2 font-medium">ID</th>
                                        <th class="border border-gray-300 bg-gray-50 px-3 py-2 font-medium">Name and
                                            surname
                                        </th>
                                        <th class="border border-gray-300 bg-gray-50 px-3 py-2 font-medium">TKT Number
                                        </th>
                                        <th class="border border-gray-300 bg-gray-50 px-3 py-2 font-medium">Sold value
                                        </th>
                                        <th v-if="invoice.can_see_buying_value" class="border border-gray-300 bg-gray-50 px-3 py-2 font-medium">Buying
                                            value
                                        </th>
                                        <th class="border border-gray-300 bg-gray-50 px-3 py-2 font-medium">Bill</th>
                                        <th class="border border-gray-300 bg-gray-50 px-3 py-2 font-medium">QB</th>
                                    </tr>
                                    </thead>
                                    <tbody>
                                    <tr v-if="order.persons.length === 0">
                                        <td :colspan="invoice.can_see_buying_value ? 7 : 6"
                                            class="border border-gray-300 px-3 py-4 text-center text-gray-400">No
                                            persons.
                                        </td>
                                    </tr>
                                    <tr v-for="person in order.persons" :key="person.id">
                                        <td class="border border-gray-300 px-3 py-2">{{ person.id }}</td>
                                        <td class="border border-gray-300 px-3 py-2">
                                            <span class="inline-flex items-center gap-1.5">
                                                {{ person.name_surname }}
                                                <button
                                                    v-if="canHideNames"
                                                    type="button"
                                                    class="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded border disabled:opacity-60"
                                                    :class="person.hide_name ? 'border-amber-300 bg-amber-50 text-amber-600 hover:bg-amber-100' : 'border-gray-300 bg-white text-gray-400 hover:bg-gray-50 hover:text-gray-600'"
                                                    :title="person.hide_name ? 'Name hidden on the analytical breakdown — click to show it' : 'Hide the name on the analytical breakdown'"
                                                    :aria-label="person.hide_name ? 'Show name on the analytical breakdown' : 'Hide name on the analytical breakdown'"
                                                    :aria-pressed="person.hide_name"
                                                    :disabled="person._savingHideName"
                                                    @click="toggleHideName(person)"
                                                >
                                                    <svg v-if="person.hide_name" class="h-3.5 w-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                                                        <path stroke-linecap="round" stroke-linejoin="round" d="M3.98 8.223A10.477 10.477 0 001.934 12C3.226 16.338 7.244 19.5 12 19.5c.993 0 1.953-.138 2.863-.395M6.228 6.228A10.45 10.45 0 0112 4.5c4.756 0 8.773 3.162 10.065 7.498a10.523 10.523 0 01-4.293 5.774M6.228 6.228L3 3m3.228 3.228l3.65 3.65m7.894 7.894L21 21m-3.228-3.228l-3.65-3.65m0 0a3 3 0 10-4.243-4.243m4.242 4.242L9.88 9.88"/>
                                                    </svg>
                                                    <svg v-else class="h-3.5 w-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                                                        <path stroke-linecap="round" stroke-linejoin="round" d="M2.036 12.322a1.012 1.012 0 010-.639C3.423 7.51 7.36 4.5 12 4.5c4.638 0 8.573 3.007 9.963 7.178.07.207.07.431 0 .639C20.577 16.49 16.64 19.5 12 19.5c-4.638 0-8.573-3.007-9.963-7.178z"/>
                                                        <path stroke-linecap="round" stroke-linejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"/>
                                                    </svg>
                                                </button>
                                            </span>
                                        </td>
                                        <td class="border border-gray-300 px-3 py-2">
                                            {{ person.tkt_number ?? '—' }}
                                            <RouterLink
                                                v-if="person.aqp_invoice"
                                                :to="routeUrl('aqpInvoices.show', person.aqp_invoice.id)"
                                                class="ml-1 inline-block rounded bg-indigo-50 px-1.5 py-0.5 text-xs font-medium text-indigo-700 hover:bg-indigo-100"
                                                :title="`On AQP invoice ${person.aqp_invoice.gen_id}`"
                                            >{{ person.aqp_invoice.gen_id }}</RouterLink>
                                        </td>
                                        <td class="border border-gray-300 px-3 py-2 tabular-nums">
                                            {{ money(person.sold_value) }}
                                        </td>
                                        <td v-if="invoice.can_see_buying_value" class="border border-gray-300 px-3 py-2 tabular-nums">
                                            {{ money(person.buying_value) }}
                                        </td>
                                        <td class="border border-gray-300 px-3 py-2">
                                            <a
                                                v-if="person.bill_id"
                                                :href="routeUrl('supplierBills.show', person.bill_id)"
                                                target="_blank"
                                                rel="noopener"
                                                class="inline-flex items-center gap-1 rounded bg-blue-600 px-3 py-1 text-white hover:bg-blue-700"
                                            >
                                                <svg class="h-4 w-4" fill="none" stroke="currentColor" stroke-width="2"
                                                     viewBox="0 0 24 24">
                                                    <rect x="2.5" y="6" width="19" height="12" rx="2"/>
                                                    <circle cx="12" cy="12" r="2.5"/>
                                                </svg>
                                                Bill
                                            </a>
                                            <span v-else
                                                  class="inline-flex items-center gap-1 rounded bg-gray-200 px-3 py-1 text-gray-400">
                                                    <svg class="h-4 w-4" fill="none" stroke="currentColor"
                                                         stroke-width="2" viewBox="0 0 24 24"><rect x="2.5" y="6"
                                                                                                    width="19"
                                                                                                    height="12" rx="2"/><circle
                                                        cx="12" cy="12" r="2.5"/></svg>
                                                    Bill
                                                </span>
                                        </td>
                                        <td class="border border-gray-300 px-3 py-2">
                                            <a
                                                v-if="person.qb_link"
                                                :href="person.qb_link"
                                                target="_blank"
                                                rel="noopener"
                                                class="inline-flex items-center gap-1 rounded bg-blue-600 px-3 py-1 text-white hover:bg-blue-700"
                                            >
                                                <svg class="h-4 w-4" fill="none" stroke="currentColor" stroke-width="2"
                                                     viewBox="0 0 24 24">
                                                    <path stroke-linecap="round" stroke-linejoin="round"
                                                          d="M2.25 3h1.5l1.5 12h13.5l1.5-9H5.25M9 20.25a.75.75 0 11-1.5 0 .75.75 0 011.5 0zm9 0a.75.75 0 11-1.5 0 .75.75 0 011.5 0z"/>
                                                </svg>
                                                QB
                                            </a>
                                            <span v-else
                                                  class="inline-flex items-center gap-1 rounded bg-gray-200 px-3 py-1 text-gray-400">
                                                    <svg class="h-4 w-4" fill="none" stroke="currentColor"
                                                         stroke-width="2" viewBox="0 0 24 24"><path
                                                        stroke-linecap="round" stroke-linejoin="round"
                                                        d="M2.25 3h1.5l1.5 12h13.5l1.5-9H5.25M9 20.25a.75.75 0 11-1.5 0 .75.75 0 011.5 0zm9 0a.75.75 0 11-1.5 0 .75.75 0 011.5 0z"/></svg>
                                                    QB
                                                </span>
                                        </td>
                                    </tr>
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    </div>
                </div>
            </FullWidthBox>

            <FullWidthBox v-if="invoice.lines.length" title="Line items" :collapsible="false" class="mb-6">
                <div class="overflow-x-auto">
                    <table class="w-full text-sm">
                        <thead>
                        <tr class="border-b text-left text-gray-500">
                            <th class="py-2 pr-2">Description</th>
                            <th class="py-2 pr-2">Destination</th>
                            <th class="py-2 pl-2 text-right">Amount</th>
                        </tr>
                        </thead>
                        <tbody>
                        <tr v-for="line in invoice.lines" :key="line.id" class="border-b last:border-0">
                            <td class="py-2 pr-2">{{ line.description ?? '—' }}</td>
                            <td class="py-2 pr-2">{{ line.destination ?? '—' }}</td>
                            <td class="py-2 pl-2 text-right tabular-nums">{{ money(line.amount) }}</td>
                        </tr>
                        </tbody>
                    </table>
                </div>
            </FullWidthBox>

            <FullWidthBox v-if="relatedCreditNotes.length" title="Related credit notes" :collapsible="false" class="mb-6">
                <CustomerTransactionLinks :links="relatedCreditNotes" @unlink="toUnlink = $event" />
            </FullWidthBox>

            <FullWidthBox v-if="invoice.connected.length" title="Connected payments" :collapsible="false">
                <CustomerTransactionLinks
                    :links="invoice.connected"
                    :total="connectedTotal"
                    @unlink="toUnlink = $event"
                />
            </FullWidthBox>

            <DocumentsBox
                ref="documentsBox"
                :entity="DOCUMENT_ENTITY.CUSTOMER_INVOICE"
                :id="invoice.id"
                :can-manage="canManageDocuments"
                :can-view="canManageDocuments"
                :category-options="documentTypeOptions"
                :category-labels="CUSTOMER_INVOICE_DOCUMENT_CATEGORIES"
                :show-add-button="false"
            />

            <!-- Per-invoice actions — defined locally and permission-gated (Actions.vue). -->
            <InvoiceActions
                :invoice="invoice"
                :show="actionsOpen"
                :show-view-action="false"
                :show-add-document="true"
                @close="actionsOpen = false"
                @add-document="documentsBox?.openUpload()"
                @deleted="router.push(routeUrl('customers.show', invoice.customer.id))"
            />

            <UnlinkConfirmDialog
                :link="toUnlink"
                party="customer"
                :message="unlinkMessage"
                :processing="unlinking"
                @confirm="confirmUnlink"
                @cancel="toUnlink = null"
            />
        </template>
    </AppLayout>
</template>
