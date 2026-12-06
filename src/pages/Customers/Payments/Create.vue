<script setup>
import { computed, onMounted, reactive, ref } from 'vue';
import { todayApiDate } from '../../../helpers/date';
import { RouterLink, useRoute, useRouter } from 'vue-router';
import api from '../../../helpers/api';
import { money } from '../../../helpers/money';
import { castResource, castMutation } from '../../../types/responses.js';
import { routeUrl } from '../../../helpers/route.js';
import AppLayout from '../../../layouts/AppLayout.vue';
import FullWidthBox from '../../../components/FullWidthBox.vue';
import Button from '../../../components/Button.vue';
import Loader from '../../../components/Loader.vue';
import CustomerDetails from '../../../components/CustomerDetails.vue';
import InputText from '../../../components/Form/InputText.vue';
import DateInput from '../../../components/Form/DateInput.vue';
import InputNumber from '../../../components/Form/InputNumber.vue';
import Textarea from '../../../components/Form/Textarea.vue';
import SearchSelect from '../../../components/Form/SearchSelect.vue';
import { usePaymentMethodsRepository } from '../../../repositories/paymentMethods.js';

// Create a customer payment. Nested under a customer (route param); POSTs the
// flat /customers/payments endpoint with customer_id in the body.
const route = useRoute();
const router = useRouter();

const customerId = route.params.customer;
// Opened from an AQP invoice ("Register payment"): the amount is pre-filled
// with what is still open on its invoices, and saving pays those invoices.
const aqpInvoiceId = route.query.aqp_invoice_id ? Number(route.query.aqp_invoice_id) : null;
const aqpInvoice = ref(null);

const form = reactive({
    payment_method_id: null,
    amount: null,
    on_date: todayApiDate(),   // API d.m.Y; defaults to today
    reference: '',
    transaction_nr: '',
    notes: '',
});

const paymentMethodsRepo = usePaymentMethodsRepository();
// Incoming methods, as [{ value, label }] for SearchSelect — reactive off the cache.
const paymentMethods = computed(() => paymentMethodsRepo.incoming());
const customer = ref(null);
const errors = ref({});
const processing = ref(false);
const loaded = ref(false);

onMounted(async () => {
    const { data } = await api.get(`/customers/customers/${customerId}`);
    customer.value = castResource(data);

    if (aqpInvoiceId) {
        const aqp = castResource((await api.get(`/customers/aqp-invoices/${aqpInvoiceId}`)).data);
        aqpInvoice.value = aqp;
        form.amount = aqp.payment?.open_amount ?? null;
        form.notes = `AQP invoice ${aqp.gen_id}`;
    }

    loaded.value = true;
});

async function submit() {
    if (processing.value) {
        return;
    }

    processing.value = true;
    errors.value = {};

    try {
        const { data } = await api.post('/customers/payments', {
            ...form,
            customer_id: customerId,
            ...(aqpInvoiceId ? { aqp_invoice_id: aqpInvoiceId } : {}),
        });
        router.push(aqpInvoiceId ? routeUrl('aqpInvoices.show', aqpInvoiceId) : routeUrl('customerPayments.show', castMutation(data).id));
    } catch (error) {
        if (error.response?.status === 422) {
            errors.value = Object.fromEntries(
                Object.entries(error.response.data.errors ?? {}).map(([field, messages]) => [field, messages[0]]),
            );
        } else {
            throw error;
        }
    } finally {
        processing.value = false;
    }
}
</script>

<template>
    <AppLayout title="Create a Customer Payment" fluid>
        <Loader v-if="! loaded" />

        <form v-else class="space-y-6" @submit.prevent="submit">
            <div class="grid grid-cols-1 gap-6 lg:grid-cols-[40%_60%]">
                <CustomerDetails v-if="customer" :customer="customer" />

                <FullWidthBox title="Payment details" :collapsible="false">
                    <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <SearchSelect v-model="form.payment_method_id" :options="paymentMethods" label="Payment method *" placeholder="Select a payment method" :error="errors.payment_method_id" />
                        <InputNumber v-model="form.amount" label="Amount *" :error="errors.amount" />
                        <DateInput v-model="form.on_date" label="Date *" :error="errors.on_date" />
                        <InputText v-model="form.transaction_nr" label="Transaction #" :error="errors.transaction_nr" />
                        <InputText v-model="form.reference" label="Reference" :error="errors.reference" />
                    </div>
                    <div v-if="aqpInvoice" class="mt-4 rounded border border-indigo-200 bg-indigo-50 px-3 py-2 text-sm text-indigo-900">
                        <p class="font-medium">From AQP invoice {{ aqpInvoice.gen_id }}: saving pays these invoices (oldest first, up to the amount).</p>
                        <p v-if="errors.aqp_invoice_id" class="mt-1 text-red-700">{{ errors.aqp_invoice_id }}</p>
                        <table class="mt-2 w-full text-xs">
                            <thead>
                                <tr class="text-left text-indigo-700">
                                    <th class="py-1">Invoice</th>
                                    <th class="py-1">Date</th>
                                    <th class="py-1 text-right">Persons on AQP</th>
                                    <th class="py-1 text-right">Open</th>
                                    <th class="py-1 text-right">To pay</th>
                                </tr>
                            </thead>
                            <tbody>
                                <tr v-for="row in aqpInvoice.payment.allocations.slice(0, 4)" :key="row.invoice_id" class="border-t border-indigo-100">
                                    <td class="py-1">{{ row.gen_id }}</td>
                                    <td class="py-1">{{ row.on_date }}</td>
                                    <td class="py-1 text-right tabular-nums">{{ money(row.persons_amount) }}</td>
                                    <td class="py-1 text-right tabular-nums">{{ money(row.open_amount) }}</td>
                                    <td class="py-1 text-right font-medium tabular-nums">{{ money(row.to_pay) }}</td>
                                </tr>
                            </tbody>
                        </table>
                        <p class="mt-2 text-xs">
                            <template v-if="aqpInvoice.payment.allocations.length > 4">Showing 4 of {{ aqpInvoice.payment.allocations.length }} invoices. </template>
                            <a :href="routeUrl('aqpInvoices.show', aqpInvoice.id)" target="_blank" rel="noopener" class="font-medium text-indigo-700 underline hover:text-indigo-900">Open AQP invoice {{ aqpInvoice.gen_id }} in a new tab</a>
                        </p>
                    </div>
                    <div class="mt-4">
                        <Textarea v-model="form.notes" label="Notes" :error="errors.notes" />
                    </div>
                </FullWidthBox>
            </div>

            <footer class="flex items-center justify-end gap-3 rounded-lg border border-gray-200 bg-white px-6 py-3 shadow-lg">
                <RouterLink :to="aqpInvoiceId ? routeUrl('aqpInvoices.show', aqpInvoiceId) : routeUrl('customers.show', customerId)" class="rounded border border-gray-300 px-4 py-1.5 text-sm hover:bg-gray-50">Cancel</RouterLink>
                <Button type="submit" variant="primary" :disabled="processing || ! loaded">
                    {{ processing ? 'Saving…' : 'Create payment' }}
                </Button>
            </footer>
        </form>
    </AppLayout>
</template>
