<script setup>
import { ref } from 'vue';
import { RouterLink } from 'vue-router';
import api from '../../../helpers/api';
import { routeUrl } from '../../../helpers/route.js';
import { castResource } from '../../../types/responses.js';
import { downloadFile } from '../../../helpers/download.js';
import { todayApiDate } from '../../../helpers/date.js';
import { useNotificationsStore } from '../../../stores/notifications';
import { useAuthStore } from '../../../stores/auth';
import AppLayout from '../../../layouts/AppLayout.vue';
import FullWidthBox from '../../../components/FullWidthBox.vue';
import Button from '../../../components/Button.vue';
import InputText from '../../../components/Form/InputText.vue';
import DateInput from '../../../components/Form/DateInput.vue';
import AsyncSelect from '../../../components/Form/AsyncSelect.vue';

// Departments Excel outside of an AQP invoice: pick a customer, download every
// traveller not on an AQP invoice yet, send it to fill in the DEPARTMENT
// column, then upload it back: one AQP invoice is created per department.
const auth = useAuthStore();
const notifications = useNotificationsStore();

const customerId = ref(null);
const customerName = ref('');
const onDate = ref(todayApiDate());
const note = ref('');
const downloading = ref(false);
const uploading = ref(false);
const fileInput = ref(null);
const created = ref(null);
const errors = ref({});

async function download() {
    if (! customerId.value) {
        return;
    }

    downloading.value = true;

    try {
        await downloadFile('/customers/aqp-invoices/departments-excel', {
            fallbackName: `AQP-departments-${customerId.value}.xlsx`,
            config: { params: { customer_id: customerId.value } },
        });
    } catch (error) {
        notifications.push({ type: 'error', message: error.response?.data?.errors?.customer_id?.[0] ?? 'Could not download the Excel.' });
    } finally {
        downloading.value = false;
    }
}

async function upload(event) {
    const file = event.target.files?.[0];
    event.target.value = '';

    if (! file || ! customerId.value) {
        return;
    }

    uploading.value = true;
    errors.value = {};
    created.value = null;

    try {
        const body = new FormData();
        body.append('customer_id', customerId.value);
        body.append('on_date', onDate.value ?? '');
        if (note.value) {
            body.append('note', note.value);
        }
        body.append('file', file);
        const { data } = await api.post('/customers/aqp-invoices/departments-excel', body);
        created.value = castResource(data);
        notifications.push({ type: 'success', message: `${created.value.length} AQP invoice(s) created.` });
    } catch (error) {
        errors.value = error.response?.data?.errors ?? {};
        notifications.push({ type: 'error', message: errors.value.file?.[0] ?? errors.value.on_date?.[0] ?? 'Could not read the Excel.' });
    } finally {
        uploading.value = false;
    }
}
</script>

<template>
    <AppLayout title="AQP Departments Excel" fluid>
        <FullWidthBox title="AQP Departments Excel" :collapsible="false">
            <p class="mb-4 text-sm text-gray-600">
                Pick a customer and download every traveller that is not on an AQP invoice yet. Send the Excel to fill in the
                <strong>DEPARTMENT</strong> column (a dropdown with the customer's departments, set under AQP Invoices &gt; Departments), then upload it here: one AQP invoice is created per department.
                Rows left without a department are skipped and stay available.
            </p>

            <div class="grid grid-cols-1 gap-3 md:grid-cols-3">
                <AsyncSelect
                    :key="customerId ?? 'none'"
                    v-model="customerId"
                    label="Customer *"
                    url="customers/aqp-invoices/customers"
                    placeholder="Select a customer"
                    :initial-option="customerId ? { name: customerName } : null"
                    @change="(option) => { customerName = option?.label ?? ''; created = null; }"
                />
            </div>

            <div v-if="customerId" class="mt-6 grid grid-cols-1 gap-6 md:grid-cols-2">
                <div class="rounded border border-gray-200 p-4">
                    <h3 class="mb-2 font-semibold">1. Download</h3>
                    <p class="mb-3 text-sm text-gray-500">All travellers of {{ customerName || 'this customer' }} not on an AQP invoice yet, with an empty DEPARTMENT column.</p>
                    <Button variant="primary" :loading="downloading" @click="download">Download Excel</Button>
                </div>

                <div class="rounded border border-gray-200 p-4">
                    <h3 class="mb-2 font-semibold">2. Upload filled Excel</h3>
                    <div class="grid grid-cols-1 gap-3 md:grid-cols-2">
                        <DateInput v-model="onDate" label="AQP invoice date *" :error="errors.on_date?.[0]" />
                        <InputText v-model="note" label="Note" placeholder="Optional" />
                    </div>
                    <input ref="fileInput" type="file" accept=".xlsx,.xls,.csv" class="hidden" @change="upload">
                    <Button class="mt-3" variant="primary" :loading="uploading" :disabled="! onDate" @click="fileInput?.click()">Upload and create AQP invoices</Button>
                </div>
            </div>

            <div v-if="created?.length" class="mt-6 rounded border border-green-200 bg-green-50 p-4 text-sm">
                <p class="mb-2 font-semibold text-green-800">Created AQP invoices</p>
                <ul class="space-y-1">
                    <li v-for="invoice in created" :key="invoice.id">
                        <RouterLink v-if="auth.can('aqpInvoices.show')" :to="routeUrl('aqpInvoices.show', invoice.id)" class="text-red-600 hover:underline">{{ invoice.gen_id }}</RouterLink>
                        <span v-else>{{ invoice.gen_id }}</span>
                        · {{ invoice.department }} · {{ invoice.persons_count }} persons
                    </li>
                </ul>
            </div>
        </FullWidthBox>
    </AppLayout>
</template>
