<script setup>
import { ref } from 'vue';
import AppLayout from '../../../layouts/AppLayout.vue';
import FullWidthBox from '../../../components/FullWidthBox.vue';
import AsyncSelect from '../../../components/Form/AsyncSelect.vue';
import CustomerDepartments from '../Customers/Departments.vue';

// Departments of each AQP customer in one place: pick a customer, then add,
// upload or rename its departments. The departments Excel only offers these
// as a dropdown, and the upload only accepts these names.
const customer = ref(null);
const customerId = ref(null);

function onChange(option) {
    // The picker labels AQP-type customers with "(AQP)".
    customer.value = option ? { name: option.label, is_aqp: /\(AQP\)$/.test(option.label ?? '') } : null;
}
</script>

<template>
    <AppLayout title="AQP Departments" fluid>
        <FullWidthBox title="AQP Departments" :collapsible="false">
            <p class="mb-4 text-sm text-gray-600">
                Each AQP customer has its own departments. The departments Excel you send to the customer only lets them pick one of these
                from a dropdown, so the names always match the ones in the system.
            </p>
            <div class="grid grid-cols-1 gap-3 md:grid-cols-3">
                <AsyncSelect
                    v-model="customerId"
                    label="Customer *"
                    url="customers/aqp-invoices/customers"
                    placeholder="Select an AQP customer"
                    @change="onChange"
                />
            </div>
        </FullWidthBox>

        <template v-if="customer && customerId">
            <div v-if="! customer.is_aqp" class="mt-4 rounded border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
                Only AQP customers have departments. Change the customer's type to AQP first.
            </div>
            <div v-else class="mt-4">
                <CustomerDepartments :key="customerId" :customer="{ id: customerId }" />
            </div>
        </template>
    </AppLayout>
</template>
