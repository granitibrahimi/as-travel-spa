<script setup>
import { computed, onMounted, ref } from 'vue';
import {RouterLink, useRoute, useRouter} from 'vue-router';
import api from '../../../helpers/api';
import { castResource, castMutation } from '../../../types/responses.js';
import { money } from '../../../helpers/money';
import { routeUrl } from '../../../helpers/route.js';
import { useFormOptionsStore } from '../../../stores/formOptions';
import AppLayout from '../../../layouts/AppLayout.vue';
import FullWidthBox from '../../../components/FullWidthBox.vue';
import Button from '../../../components/Button.vue';
import InputText from '../../../components/Form/InputText.vue';
import InputNumber from '../../../components/Form/InputNumber.vue';
import DateInput from '../../../components/Form/DateInput.vue';
import Select from '../../../components/Form/Select.vue';
import Textarea from '../../../components/Form/Textarea.vue';
import AsyncSelect from '../../../components/Form/AsyncSelect.vue';
import { hasDepartments } from '../../../helpers/customers.js';

// Create a customer invoice: a nested orders→persons editor scoped to a
// customer (route param). Mirrors the platform CreateCustomerInvoiceAction
// payload (orders[], dates d.m.Y). Supplier/destination use the autosuggest
// endpoints; products come from the shared formOptions store. Rows can be
// pre-filled by importing an Excel file.
const route = useRoute();
const router = useRouter();
const formOptions = useFormOptionsStore();


const customer = ref(null);
const orders = ref([]);
// AQP customers have departments; the invoice can optionally go to one.
const departments = ref([]);
const departmentId = ref(null);
const departmentOptions = computed(() => departments.value.map((department) => ({ value: department.id, label: department.name })));
const saving = ref(false);
const importing = ref(false);
const error = ref('');
const errors = ref({});

// Validation errors come back keyed like `orders.0.supplier` / `orders.0.persons.1.sold_value`.
function orderError(orderIndex, field) {
    return errors.value[`orders.${orderIndex}.${field}`];
}

function personError(orderIndex, personIndex, field) {
    return errors.value[`orders.${orderIndex}.persons.${personIndex}.${field}`];
}

// Payment methods marked "In invoice": a ticket already paid with one of them
// gets a pending supplier payment linked to its bill, plus the bill file.
// Loaded live from the API (not the cached form options), so a method ticked
// "In invoice" shows up right away.
const inInvoiceMethods = ref([]);
const inInvoiceMethodOptions = computed(() => inInvoiceMethods.value
    .map((method) => ({ value: method.id, label: method.name })));

// One ticket (supplier + TKT number) is one bill, so its payment method and
// bill file are asked once: on the first person of the ticket, across orders.
function ticketKey(order, person) {
    const tkt = String(person.tkt_number ?? '').trim();

    return tkt === '' ? null : `${order.supplier ?? ''}#${tkt}`;
}

function ticketLead(orderIndex, personIndex) {
    const order = orders.value[orderIndex];
    const key = ticketKey(order, order.persons[personIndex]);

    if (key === null) {
        return order.persons[personIndex];
    }

    for (const candidateOrder of orders.value) {
        for (const candidate of candidateOrder.persons) {
            if (ticketKey(candidateOrder, candidate) === key) {
                return candidate;
            }
        }
    }

    return order.persons[personIndex];
}

const isTicketLead = (orderIndex, personIndex) => ticketLead(orderIndex, personIndex) === orders.value[orderIndex].persons[personIndex];

function methodName(id) {
    return inInvoiceMethodOptions.value.find((option) => option.value === id)?.label ?? '';
}

function onBillFile(person, event) {
    person.bill_file = event.target.files?.[0] ?? null;
}

// Nested payload → multipart FormData with Laravel's bracket keys
// (orders[0][persons][1][bill_file]). Nulls go as '' (Laravel reads them as null).
function toFormData(value, formData = new FormData(), prefix = '') {
    if (value instanceof File) {
        formData.append(prefix, value);
    } else if (Array.isArray(value)) {
        value.forEach((item, index) => toFormData(item, formData, `${prefix}[${index}]`));
    } else if (value !== null && typeof value === 'object') {
        Object.entries(value).forEach(([key, item]) => toFormData(item, formData, prefix ? `${prefix}[${key}]` : key));
    } else {
        formData.append(prefix, value ?? '');
    }

    return formData;
}

const productOptions = computed(() => formOptions.products.map((product) => ({ value: product.id, label: product.name })));

const total = computed(() => orders.value.reduce(
    (sum, order) => sum + order.persons.reduce((s, person) => s + (parseFloat(person.sold_value) || 0), 0),
    0,
));

function blankPerson() {
    return { id: null, name_surname: '', sold_value: '', buying_value: '', tkt_number: '', payment_method_id: null, bill_file: null };
}

function blankOrder() {
    return {
        supplier: null,
        supplierOption: null,
        product: null,
        destination: null,
        destinationOption: null,
        extra_info: '',
        start_date: '',
        return_date: '',
        persons: [blankPerson()],
    };
}

// Map an imported/api order shape ({ supplier:{id,name}, ... }) into an editor row.
function toEditorOrder(order) {
    return {
        supplier: order.supplier?.id ?? null,
        supplierOption: order.supplier ?? null,
        product: order.product?.id ?? null,
        destination: order.destination?.id ?? null,
        destinationOption: order.destination ?? null,
        extra_info: order.extra_info ?? '',
        start_date: order.start_date ?? '',
        return_date: order.return_date ?? '',
        persons: (order.persons ?? []).map((person) => ({
            id: null,
            name_surname: person.name_surname ?? '',
            sold_value: person.sold_value,
            buying_value: person.buying_value,
            tkt_number: person.tkt_number ?? '',
            payment_method_id: null,
            bill_file: null,
        })),
    };
}

onMounted(async () => {
    orders.value = [blankOrder()];

    api.get('/customers/invoices/payment-methods')
        .then(({ data }) => { inInvoiceMethods.value = castResource(data) ?? []; })
        .catch(() => { inInvoiceMethods.value = []; });

    try {
        const { data } = await api.get(`/customers/customers/${route.params.customer}`);
        customer.value = castResource(data);
    } catch {
        customer.value = null;
    }

    if (hasDepartments(customer.value)) {
        const { data } = await api.get(`/customers/customers/${route.params.customer}/departments`);
        departments.value = castResource(data) ?? [];
    }
});

const addOrder = () => orders.value.push(blankOrder());
const removeOrder = (index) => orders.value.splice(index, 1);
const addPerson = (order) => order.persons.push(blankPerson());
const removePerson = (order, index) => order.persons.splice(index, 1);

// Duplicate an order (with its persons) right below it.
function copyOrder(index) {
    const src = orders.value[index];
    orders.value.splice(index + 1, 0, {
        supplier: src.supplier,
        supplierOption: src.supplierOption ? { ...src.supplierOption } : null,
        product: src.product,
        destination: src.destination,
        destinationOption: src.destinationOption ? { ...src.destinationOption } : null,
        extra_info: src.extra_info,
        start_date: src.start_date,
        return_date: src.return_date,
        persons: src.persons.map((person) => ({ ...person, id: null })),
    });
}

async function importExcel(event) {
    const file = event.target.files?.[0];
    event.target.value = '';

    if (!file || importing.value) {
        return;
    }

    importing.value = true;
    error.value = '';
    errors.value = {};

    try {
        const payload = new FormData();
        payload.append('file', file);
        const { data } = await api.post(`/customers/customers/${route.params.customer}/invoices/excel`, payload);
        orders.value = (data.orders ?? []).map(toEditorOrder);

        if (orders.value.length === 0) {
            orders.value = [blankOrder()];
        }
    } catch (e) {
        error.value = e.response?.data?.message ?? 'Could not import the Excel file.';
    } finally {
        importing.value = false;
    }
}

async function save() {
    if (saving.value) {
        return;
    }

    saving.value = true;
    error.value = '';
    errors.value = {};

    try {
        const payload = {
            customer_id: route.params.customer,
            customer_department_id: departmentId.value,
            orders: orders.value.map((order, oi) => ({
                supplier: order.supplier,
                product: order.product,
                destination: order.destination,
                extra_info: order.extra_info || null,
                start_date: order.start_date,
                return_date: order.return_date || null,
                persons: order.persons.map((person, pi) => {
                    const row = {
                        name_surname: person.name_surname,
                        sold_value: person.sold_value,
                        buying_value: person.buying_value,
                        tkt_number: person.tkt_number,
                    };

                    // Payment method + bill file only from the ticket's first person.
                    if (isTicketLead(oi, pi) && person.payment_method_id) {
                        row.payment_method_id = person.payment_method_id;

                        if (person.bill_file) {
                            row.bill_file = person.bill_file;
                        }
                    }

                    return row;
                }),
            })),
        };

        const hasFile = payload.orders.some((order) => order.persons.some((person) => person.bill_file));
        const { data } = await api.post('/customers/invoices', hasFile ? toFormData(payload) : payload);
        router.push(routeUrl('customerInvoices.show', castMutation(data).id));
    } catch (e) {
        if (e.response?.status === 422) {
            errors.value = Object.fromEntries(
                Object.entries(e.response.data.errors ?? {}).map(([field, messages]) => [field, messages[0]]),
            );
            error.value = e.response.data.message ?? 'Please fix the errors below.';
        } else {
            error.value = e.response?.data?.message ?? 'Could not create the invoice.';
        }
    } finally {
        saving.value = false;
    }
}
</script>

<template>
    <AppLayout :title="'New Invoice for ' + customer?.full_name" fluid>
        <FullWidthBox title="New invoice" :collapsible="false" class="mb-6">
            <template #actions>

            </template>

            <dl class="grid grid-cols-1 gap-x-8 gap-y-2 text-sm sm:grid-cols-2">
                <div class="flex gap-2"><dt class="w-24 shrink-0 font-medium text-gray-500">Customer</dt><dd>{{ customer?.full_name ?? customer?.name ?? '—' }}</dd></div>
                <div class="flex gap-2"><dt class="w-24 shrink-0 font-medium text-gray-500">Total</dt><dd class="tabular-nums">{{ money(total) }}</dd></div>
            </dl>

            <div v-if="departments.length" class="mt-4 max-w-sm">
                <Select v-model="departmentId" label="Department (optional)" :options="departmentOptions" placeholder="No department" :error="errors.customer_department_id" />
            </div>

            <p v-if="error" class="mt-3 rounded bg-red-50 px-3 py-2 text-sm text-red-700">{{ error }}</p>
        </FullWidthBox>

        <FullWidthBox
            v-for="(order, oi) in orders"
            :key="oi"
            :title="`Order ${oi + 1}`"
            :collapsible="false"
            class="mb-4"
        >
            <template #actions>
                <button type="button" class="inline-flex items-center gap-1.5 rounded bg-gray-500 px-3 py-1.5 text-sm font-medium text-white hover:bg-gray-600" @click="addPerson(order)">
                    <svg class="h-4 w-4" fill="currentColor" viewBox="0 0 24 24"><path d="M15 12a4 4 0 1 0-4-4 4 4 0 0 0 4 4Zm-9 2v-2H4v2H2v2h2v2h2v-2h2v-2Zm9 .5c-3 0-9 1.5-9 4.5v2h12l6 .006V19c0-3-6-4.5-9-4.5Z"/></svg>
                    New Person
                </button>
                <button type="button" class="inline-flex items-center gap-1.5 rounded bg-gray-800 px-3 py-1.5 text-sm font-medium text-white hover:bg-gray-900" @click="copyOrder(oi)">
                    <svg class="h-4 w-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><rect x="9" y="9" width="11" height="11" rx="1.5"/><path d="M5 15V5a1.5 1.5 0 0 1 1.5-1.5H15"/></svg>
                    Copy
                </button>
                <button v-if="orders.length > 1" type="button" class="inline-flex items-center gap-1.5 rounded bg-red-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-red-700" @click="removeOrder(oi)">
                    <svg class="h-4 w-4" fill="currentColor" viewBox="0 0 24 24"><path d="M9 3h6l1 2h4v2H4V5h4l1-2Zm-3 6h12l-1 12H7L6 9Z"/></svg>
                    Delete
                </button>
            </template>

            <div class="grid grid-cols-1 gap-6 lg:grid-cols-3">
                <!-- Order fields -->
                <div class="space-y-4 lg:col-span-1">
                    <AsyncSelect v-model="order.supplier" label="Vendor" url="/suppliers/suppliers/autosuggest" :initial-option="order.supplierOption" placeholder="Search for a supplier…" :error="orderError(oi, 'supplier')" />
                    <Select v-model="order.product" label="Product" :options="productOptions" placeholder="Choose product…" :error="orderError(oi, 'product')" />
                    <AsyncSelect v-model="order.destination" label="Destination" url="/destinations/autosuggest" :initial-option="order.destinationOption" placeholder="Search for a destination…" :error="orderError(oi, 'destination')" />
                    <div class="grid grid-cols-2 gap-3">
                        <DateInput v-model="order.start_date" label="Starting date" :error="orderError(oi, 'start_date')" />
                        <DateInput v-model="order.return_date" label="Return date" :error="orderError(oi, 'return_date')" />
                    </div>
                    <Textarea v-model="order.extra_info" label="Extra comments" :rows="3" :error="orderError(oi, 'extra_info')" />
                </div>

                <!-- Persons -->
                <div class="space-y-6 lg:col-span-2">
                    <div
                        v-for="(person, pi) in order.persons"
                        :key="pi"
                        class="grid grid-cols-1 gap-4 rounded-lg border border-gray-200 p-4 sm:grid-cols-[1fr_1fr_auto]"
                    >
                        <div class="space-y-4">
                            <InputText v-model="person.name_surname" label="Name and surname" :error="personError(oi, pi, 'name_surname')" />
                            <InputText v-model="person.tkt_number" label="TKT Number" :error="personError(oi, pi, 'tkt_number')" />
                            <template v-if="inInvoiceMethodOptions.length">
                                <Select
                                    v-if="isTicketLead(oi, pi)"
                                    v-model="person.payment_method_id"
                                    label="Payment method (optional)"
                                    :options="inInvoiceMethodOptions"
                                    placeholder="Not paid yet"
                                    :error="personError(oi, pi, 'payment_method_id')"
                                />
                                <p v-else class="text-xs text-gray-500">
                                    Same ticket as above{{ ticketLead(oi, pi).payment_method_id ? `: paid with ${methodName(ticketLead(oi, pi).payment_method_id)}` : '' }}.
                                </p>
                            </template>
                        </div>
                        <div class="space-y-4">
                            <InputNumber v-model="person.sold_value" label="Sold value" :error="personError(oi, pi, 'sold_value')" />
                            <InputNumber v-model="person.buying_value" label="Buying value" :error="personError(oi, pi, 'buying_value')" />
                            <div v-if="isTicketLead(oi, pi) && person.payment_method_id">
                                <label class="mb-1 block text-sm font-medium text-gray-700">Bill file (PDF or image) *</label>
                                <input
                                    type="file"
                                    accept=".pdf,.jpg,.jpeg,.png,.webp,.heic,.doc,.docx,.xls,.xlsx"
                                    class="block w-full rounded border border-gray-300 text-sm file:mr-3 file:border-0 file:bg-gray-100 file:px-3 file:py-2 file:text-sm hover:file:bg-gray-200"
                                    @change="onBillFile(person, $event)"
                                >
                                <p v-if="person.bill_file" class="mt-1 truncate text-xs text-gray-500">{{ person.bill_file.name }}</p>
                                <p v-if="personError(oi, pi, 'bill_file')" class="mt-1 text-sm text-red-600">{{ personError(oi, pi, 'bill_file') }}</p>
                            </div>
                        </div>
                        <div class="flex flex-row gap-2 sm:flex-col sm:justify-center">
                            <button
                                v-if="order.persons.length > 1"
                                type="button"
                                class="inline-flex h-8 w-8 items-center justify-center rounded bg-red-600 text-white hover:bg-red-700"
                                aria-label="Remove person"
                                @click="removePerson(order, pi)"
                            >
                                <svg class="h-4 w-4" fill="currentColor" viewBox="0 0 24 24"><path d="M9 3h6l1 2h4v2H4V5h4l1-2Zm-3 6h12l-1 12H7L6 9Z"/></svg>
                            </button>
                        </div>
                    </div>
                </div>
            </div>
        </FullWidthBox>

        <footer class="flex items-center justify-between gap-3 rounded-lg border border-gray-200 bg-white px-6 py-3 shadow-lg">
                <Button type="button" @click="addOrder">+ Add order</Button>
                <div class="flex gap-2">



                    <Button variant="secondary" size="sm" class="mr-6">


                        <svg class="h-4 w-4" fill="none" stroke="currentColor" stroke-width="1.5" viewBox="0 0 24 24">
                            <path stroke-linecap="round" stroke-linejoin="round" d="M15.75 15.75V18m-7.5-6.75h.008v.008H8.25v-.008Zm0 2.25h.008v.008H8.25V13.5Zm0 2.25h.008v.008H8.25v-.008Zm0 2.25h.008v.008H8.25V18Zm2.498-6.75h.007v.008h-.007v-.008Zm0 2.25h.007v.008h-.007V13.5Zm0 2.25h.007v.008h-.007v-.008Zm0 2.25h.007v.008h-.007V18Zm2.504-6.75h.008v.008h-.008v-.008Zm0 2.25h.008v.008h-.008V13.5Zm0 2.25h.008v.008h-.008v-.008Zm0 2.25h.008v.008h-.008V18Zm2.498-6.75h.008v.008h-.008v-.008Zm0 2.25h.008v.008h-.008V13.5ZM8.25 6h7.5v2.25h-7.5V6ZM12 2.25c-1.892 0-3.758.11-5.593.322C5.307 2.7 4.5 3.65 4.5 4.757V19.5a2.25 2.25 0 0 0 2.25 2.25h10.5a2.25 2.25 0 0 0 2.25-2.25V4.757c0-1.108-.806-2.057-1.907-2.185A48.507 48.507 0 0 0 12 2.25Z" />
                        </svg>
                        <label class="cursor-pointer">
                            {{ importing ? 'Importing…' : 'Import from Excel' }}
                            <input type="file" accept=".xls,.xlsx" class="hidden" :disabled="importing" @change="importExcel">
                        </label>
                    </Button>
                    <Button type="button" @click="router.back()">Cancel</Button>
                    <Button type="button" variant="primary" :loading="saving" @click="save">Create invoice</Button>
            </div>
        </footer>

    </AppLayout>
</template>
