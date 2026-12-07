<script setup>
import { computed, onMounted, reactive, ref } from 'vue';
import { RouterLink, useRoute, useRouter } from 'vue-router';
import { money } from '../../../helpers/money';
import api from '../../../helpers/api';
import { routeUrl } from '../../../helpers/route.js';
import { todayApiDate } from '../../../helpers/date.js';
import { castMutation, castResource } from '../../../types/responses.js';
import AppLayout from '../../../layouts/AppLayout.vue';
import FullWidthBox from '../../../components/FullWidthBox.vue';
import Button from '../../../components/Button.vue';
import InputText from '../../../components/Form/InputText.vue';
import Textarea from '../../../components/Form/Textarea.vue';
import Select from '../../../components/Form/Select.vue';
import DateInput from '../../../components/Form/DateInput.vue';
import AsyncSelect from '../../../components/Form/AsyncSelect.vue';
import Loader from '../../../components/Loader.vue';

// Build a new AQP invoice (no :id) or change an existing one (:id): pick the
// customer, then tick the order persons of their invoices that go on it.
// Persons already on another AQP invoice are not offered.
const route = useRoute();
const router = useRouter();

const editingId = route.params.id ?? null;
const isEdit = Boolean(editingId);

const form = reactive({
    customer_id: route.query.customer_id ? Number(route.query.customer_id) : null,
    on_date: todayApiDate(),
    note: '',
    department: '',
});
const customerLabel = ref(route.query.customer_name ? String(route.query.customer_name) : '');
const genId = ref('');

// Persons already on this AQP invoice (edit) — always listed, ticked at start.
const ownPersons = ref([]);
// The customer's persons that aren't on any AQP invoice.
const available = ref([]);
// The customer's departments (AQP Invoices > Departments); the AQP invoice can
// only take one of these. An older free-text value stays selectable on edit.
const customerDepartments = ref([]);
const departmentOptions = computed(() => {
    const names = [...customerDepartments.value];
    if (form.department && ! names.includes(form.department)) {
        names.unshift(form.department);
    }
    return names.map((name) => ({ value: name, label: name }));
});
const truncated = ref(false);
const limit = ref(0);
const selected = ref(new Set());

const personFilters = reactive({ from: '', to: '', q: '' });
const loadingPersons = ref(false);
const loaded = ref(! isEdit);
const errors = ref({});
const processing = ref(false);

const rows = computed(() => {
    const own = ownPersons.value.filter((person) => matchesFilters(person));
    const ownIds = new Set(ownPersons.value.map((person) => person.key));

    return [...own, ...available.value.filter((person) => ! ownIds.has(person.key))];
});

const selectedRows = computed(() => [...ownPersons.value, ...available.value]
    .filter((person, index, all) => selected.value.has(person.key) && all.findIndex((p) => p.key === person.key) === index));

const selectedTotals = computed(() => {
    const sold = selectedRows.value.reduce((sum, person) => sum + Number(person.sold_value || 0), 0);
    const buying = selectedRows.value.reduce((sum, person) => sum + Number(person.buying_value || 0), 0);

    return { count: selectedRows.value.length, sold, buying, svc: sold - buying };
});

const allVisibleSelected = computed(() => rows.value.length > 0 && rows.value.every((person) => selected.value.has(person.key)));

function matchesFilters(person) {
    // Own persons follow the same search the server applies to the free ones.
    const q = personFilters.q.trim().toLowerCase();

    if (q && ! [person.name_surname, person.tkt_number, person.invoice?.gen_id].some((value) => String(value ?? '').toLowerCase().includes(q))) {
        return false;
    }

    const date = toSortable(person.invoice?.on_date);

    if (personFilters.from && date < toSortable(personFilters.from)) {
        return false;
    }

    return ! (personFilters.to && date > toSortable(personFilters.to));
}

function toSortable(dmy) {
    if (! dmy) {
        return '';
    }

    const [d, m, y] = dmy.split('.');

    return `${y}-${m}-${d}`;
}

function toggle(person) {
    const next = new Set(selected.value);

    if (next.has(person.key)) {
        next.delete(person.key);
    } else {
        next.add(person.key);
    }

    selected.value = next;
}

function toggleAll() {
    const next = new Set(selected.value);
    const select = ! allVisibleSelected.value;

    rows.value.forEach((person) => (select ? next.add(person.key) : next.delete(person.key)));
    selected.value = next;
}

async function loadPersons() {
    if (! form.customer_id) {
        available.value = [];
        return;
    }

    loadingPersons.value = true;

    try {
        const { data } = await api.get('/customers/aqp-invoices/available-persons', {
            params: {
                customer_id: form.customer_id,
                from: personFilters.from || undefined,
                to: personFilters.to || undefined,
                q: personFilters.q || undefined,
            },
        });
        const result = castResource(data);
        available.value = result.persons ?? [];
        truncated.value = Boolean(result.truncated);
        limit.value = result.limit ?? 0;
        customerDepartments.value = result.departments ?? [];
    } finally {
        loadingPersons.value = false;
    }
}

function clearPersonFilters() {
    personFilters.from = '';
    personFilters.to = '';
    personFilters.q = '';
    loadPersons();
}

function onCustomerChange(option) {
    customerLabel.value = option?.label ?? '';
    selected.value = new Set();
    loadPersons();
}

onMounted(async () => {
    if (isEdit) {
        const { data } = await api.get(`/customers/aqp-invoices/${editingId}`);
        const aqpInvoice = castResource(data);

        genId.value = aqpInvoice.gen_id;
        form.customer_id = aqpInvoice.customer?.id ?? null;
        customerLabel.value = aqpInvoice.customer?.name ?? '';
        form.on_date = aqpInvoice.on_date;
        form.note = aqpInvoice.note ?? '';
        form.department = aqpInvoice.department ?? '';
        ownPersons.value = aqpInvoice.persons ?? [];
        selected.value = new Set(ownPersons.value.map((person) => person.key));
        loaded.value = true;
    }

    if (form.customer_id) {
        await loadPersons();
    }
});

async function submit() {
    if (processing.value) {
        return;
    }

    processing.value = true;
    errors.value = {};

    const payload = {
        on_date: form.on_date,
        note: form.note,
        department: form.department,
        person_ids: selectedRows.value.filter((person) => person.kind !== 'credit_note').map((person) => person.id),
        // Credit note travellers count with a minus amount.
        credit_person_ids: selectedRows.value.filter((person) => person.kind === 'credit_note').map((person) => person.id),
    };

    try {
        const { data } = isEdit
            ? await api.put(`/customers/aqp-invoices/${editingId}`, payload)
            : await api.post('/customers/aqp-invoices', { ...payload, customer_id: form.customer_id });

        router.push(routeUrl('aqpInvoices.show', isEdit ? editingId : castMutation(data).id));
    } catch (error) {
        if (error.response?.status === 422) {
            errors.value = Object.fromEntries(
                Object.entries(error.response.data.errors ?? {}).map(([field, messages]) => [field, messages[0]]),
            );

            // Someone else may have taken a person meanwhile: refresh the list.
            if (errors.value.person_ids) {
                loadPersons();
            }
        } else {
            throw error;
        }
    } finally {
        processing.value = false;
    }
}

const cancelTo = isEdit ? routeUrl('aqpInvoices.show', editingId) : routeUrl('aqpInvoices.list');
const title = computed(() => (isEdit ? `Edit AQP invoice ${genId.value}` : 'New AQP invoice'));
</script>

<template>
    <AppLayout :title="title" fluid>
        <Loader v-if="! loaded" />
        <form v-else class="space-y-6" @submit.prevent="submit">
            <FullWidthBox :title="title" :collapsible="false">
                <div class="grid grid-cols-1 gap-4 md:grid-cols-4">
                    <div>
                        <AsyncSelect
                            v-if="! isEdit"
                            v-model="form.customer_id"
                            label="Customer *"
                            url="customers/aqp-invoices/customers"
                            placeholder="Search customers…"
                            :initial-option="form.customer_id && customerLabel ? { name: customerLabel } : null"
                            :error="errors.customer_id"
                            @change="onCustomerChange"
                        />
                        <InputText v-else :model-value="customerLabel" label="Customer" disabled />
                    </div>
                    <DateInput v-model="form.on_date" label="Date *" :error="errors.on_date" />
                    <Select v-model="form.department" label="Department" :options="departmentOptions" :placeholder="departmentOptions.length ? 'No department' : 'No departments for this customer'" :error="errors.department" />
                    <Textarea v-model="form.note" label="Note" :error="errors.note" :rows="1" />
                </div>
            </FullWidthBox>

            <FullWidthBox v-if="form.customer_id" title="Persons" :collapsible="false">
                <template #actions>
                    <span class="text-sm text-gray-600">
                        Selected <span class="font-semibold">{{ selectedTotals.count }}</span>,
                        sold <span class="font-semibold tabular-nums">{{ money(selectedTotals.sold) }}</span>
                    </span>
                </template>

                <div class="mb-4 grid grid-cols-1 gap-3 md:grid-cols-4">
                    <div @keydown.enter.prevent="loadPersons">
                        <InputText v-model="personFilters.q" label="Search" placeholder="Name, ticket, invoice…" />
                    </div>
                    <DateInput v-model="personFilters.from" label="Invoice date from" />
                    <DateInput v-model="personFilters.to" label="Invoice date to" />
                    <div class="flex items-end gap-2">
                        <Button type="button" variant="primary" :loading="loadingPersons" @click="loadPersons">Filter</Button>
                        <Button type="button" @click="clearPersonFilters">Clear</Button>
                    </div>
                </div>

                <p v-if="errors.person_ids" class="mb-3 rounded bg-red-50 px-3 py-2 text-sm text-red-700">{{ errors.person_ids }}</p>
                <p v-if="truncated" class="mb-3 rounded border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
                    Only the first {{ limit }} persons are shown. Narrow the invoice dates to see the rest.
                </p>

                <div class="overflow-x-auto">
                    <table class="w-full border-collapse border border-gray-300 text-sm">
                        <thead>
                            <tr class="text-left text-xs uppercase text-gray-500">
                                <th class="border border-gray-300 px-2 py-2 text-center" style="width: 40px;">
                                    <input type="checkbox" :checked="allVisibleSelected" :disabled="rows.length === 0" aria-label="Select all shown" @change="toggleAll">
                                </th>
                                <th class="border border-gray-300 px-2 py-2">Invoice</th>
                                <th class="border border-gray-300 px-2 py-2 whitespace-nowrap">Inv. date</th>
                                <th class="border border-gray-300 px-2 py-2" title="Department set on the regular invoice">Inv. department</th>
                                <th class="border border-gray-300 px-2 py-2">Traveller</th>
                                <th class="border border-gray-300 px-2 py-2">Ticket</th>
                                <th class="border border-gray-300 px-2 py-2">Product / Supplier</th>
                                <th class="border border-gray-300 px-2 py-2">Destination</th>
                                <th class="border border-gray-300 px-2 py-2 whitespace-nowrap">Travel dates</th>
                                <th class="border border-gray-300 px-2 py-2 text-right">Sold</th>
                                <th class="border border-gray-300 px-2 py-2 text-right">Buying</th>
                                <th class="border border-gray-300 px-2 py-2 text-right">SVC</th>
                            </tr>
                        </thead>
                        <tbody>
                            <tr v-if="loadingPersons">
                                <td colspan="12" class="border border-gray-300 px-2 py-2"><Loader /></td>
                            </tr>
                            <tr v-else-if="rows.length === 0">
                                <td colspan="12" class="border border-gray-300 px-2 py-4 text-center text-gray-400">No free persons on this customer's invoices.</td>
                            </tr>
                            <template v-else>
                                <tr
                                    v-for="person in rows"
                                    :key="person.key"
                                    class="cursor-pointer"
                                    :class="selected.has(person.key) ? 'bg-red-50/60' : 'hover:bg-gray-50'"
                                    @click="toggle(person)"
                                >
                                    <td class="border border-gray-300 px-2 py-2 text-center">
                                        <input type="checkbox" :checked="selected.has(person.key)" :aria-label="`Select ${person.name_surname}`" @click.stop @change="toggle(person)">
                                    </td>
                                    <td class="border border-gray-300 px-2 py-2 whitespace-nowrap">
                                        <RouterLink v-if="person.invoice" :to="person.kind === 'credit_note' ? routeUrl('customerCreditNotes.show', person.invoice.id) : routeUrl('customerInvoices.show', person.invoice.id)" target="_blank" class="text-red-600 hover:underline" @click.stop>{{ person.invoice.gen_id }}</RouterLink>
                                        <span v-if="person.kind === 'credit_note'" class="ml-1 rounded bg-amber-100 px-1 text-xs text-amber-800">Credit note</span>
                                    </td>
                                    <td class="border border-gray-300 px-2 py-2 whitespace-nowrap">{{ person.invoice?.on_date }}</td>
                                    <td class="border border-gray-300 px-2 py-2">{{ person.invoice?.department ?? '—' }}</td>
                                    <td class="border border-gray-300 px-2 py-2">
                                        {{ person.name_surname }}
                                        <span v-if="person.extra_info" class="block text-xs text-gray-500">{{ person.extra_info }}</span>
                                    </td>
                                    <td class="border border-gray-300 px-2 py-2">{{ person.tkt_number ?? '—' }}</td>
                                    <td class="border border-gray-300 px-2 py-2">
                                        {{ person.order?.product?.name ?? '—' }}
                                        <span class="block text-xs text-gray-500">{{ person.order?.supplier?.name ?? '—' }}</span>
                                    </td>
                                    <td class="border border-gray-300 px-2 py-2">{{ person.order?.destination?.name ?? '—' }}</td>
                                    <td class="border border-gray-300 px-2 py-2 whitespace-nowrap">
                                        {{ person.order?.start_date }}<template v-if="person.order?.return_date"> – {{ person.order.return_date }}</template>
                                    </td>
                                    <td class="border border-gray-300 px-2 py-2 text-right tabular-nums">{{ money(person.sold_value) }}</td>
                                    <td class="border border-gray-300 px-2 py-2 text-right tabular-nums">{{ money(person.buying_value) }}</td>
                                    <td class="border border-gray-300 px-2 py-2 text-right tabular-nums">{{ money(person.svc) }}</td>
                                </tr>
                            </template>
                        </tbody>
                        <tfoot v-if="selectedTotals.count">
                            <tr class="bg-gray-50 font-semibold">
                                <td colspan="9" class="border border-gray-300 px-2 py-2 text-right">Selected ({{ selectedTotals.count }})</td>
                                <td class="border border-gray-300 px-2 py-2 text-right tabular-nums">{{ money(selectedTotals.sold) }}</td>
                                <td class="border border-gray-300 px-2 py-2 text-right tabular-nums">{{ money(selectedTotals.buying) }}</td>
                                <td class="border border-gray-300 px-2 py-2 text-right tabular-nums">{{ money(selectedTotals.svc) }}</td>
                            </tr>
                        </tfoot>
                    </table>
                </div>
            </FullWidthBox>

            <footer class="flex items-center justify-end gap-3 rounded-lg border border-gray-200 bg-white px-6 py-3 shadow-lg">
                <RouterLink :to="cancelTo" class="rounded border border-gray-300 px-4 py-1.5 text-sm hover:bg-gray-50">Cancel</RouterLink>
                <Button type="submit" variant="primary" :disabled="processing || ! form.customer_id || selectedTotals.count === 0">
                    {{ processing ? 'Saving…' : (isEdit ? 'Save AQP invoice' : `Create AQP invoice (${selectedTotals.count})`) }}
                </Button>
            </footer>
        </form>
    </AppLayout>
</template>
