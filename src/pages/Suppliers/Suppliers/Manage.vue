<script setup>
import { computed, onMounted, reactive, ref } from 'vue';
import { RouterLink, useRoute, useRouter } from 'vue-router';
import api from '../../../helpers/api.js';
import { routeUrl } from '../../../helpers/route.js';
import { castResource, castMutation } from '../../../types/responses.js';
import AppLayout from '../../../layouts/AppLayout.vue';
import FullWidthBox from '../../../components/FullWidthBox.vue';
import Button from '../../../components/Button.vue';
import InputText from '../../../components/Form/InputText.vue';
import Textarea from '../../../components/Form/Textarea.vue';
import Select from '../../../components/Form/Select.vue';
import InputNumber from '../../../components/Form/InputNumber.vue';
import NiceCheckbox from '../../../components/Form/NiceCheckbox.vue';
import { useAuthStore } from '../../../stores/auth';
import { useFormOptionsStore } from '../../../stores/formOptions';
import { useNotificationsStore } from '../../../stores/notifications';

// Mirrors the backend DueDateTypeEnum.
const IMMEDIATE = 1;
const dueDaysTypeOptions = [
    { value: 1, label: 'Immediate' },
    { value: 2, label: 'Days before Travel Date' },
    { value: 3, label: 'Days after Creation Date' },
];

const route = useRoute();
const router = useRouter();
const auth = useAuthStore();
const formOptions = useFormOptionsStore();
const notifications = useNotificationsStore();

// Changing the bill due date needs its own permission; without it the
// fields are shown read-only and not sent.
const canEditDueDate = computed(() => auth.can('suppliers.editBillDueDate'));

const supplierId = route.params.id ?? null;
const isEdit = Boolean(supplierId);

const form = reactive({
    name: '',
    is_inland: true, // matches the column's own DB default
    unique_id: '',
    company_name: '',
    vat_nr: '',
    address: '',
    email: '',
    phone: '',
    due_days_type: 2,
    due_days: 30,
});

// Every product with an enabled flag; edit hydrates it from the supplier,
// create starts from the cached product list with nothing ticked.
const products = ref(isEdit ? [] : formOptions.products.map((product) => ({ id: product.id, name: product.name, enabled: false })));
const productFilter = ref('');

const visibleProducts = computed(() => {
    const term = productFilter.value.trim().toLowerCase();

    return term === '' ? products.value : products.value.filter((product) => product.name.toLowerCase().includes(term));
});

const enabledCount = computed(() => products.value.filter((product) => product.enabled).length);

function setVisibleProducts(enabled) {
    visibleProducts.value.forEach((product) => { product.enabled = enabled; });
}

const isImmediate = computed(() => form.due_days_type === IMMEDIATE);

const errors = ref({});
const processing = ref(false);
const loaded = ref(!isEdit);

// Edit mode hydrates from the API; create starts blank.
onMounted(async () => {
    if (!isEdit) {
        return;
    }

    const { data } = await api.get(`/suppliers/suppliers/${supplierId}`);
    const supplier = castResource(data);

    Object.assign(form, {
        name: supplier.name ?? '',
        is_inland: supplier.is_inland ?? true,
        unique_id: supplier.unique_id ?? '',
        company_name: supplier.company_name ?? '',
        vat_nr: supplier.vat_nr ?? '',
        address: supplier.address ?? '',
        email: supplier.email ?? '',
        phone: supplier.phone ?? '',
        due_days_type: supplier.due_days_type_id ?? 2,
        due_days: supplier.due_days,
    });

    products.value = (supplier.products ?? []).map((product) => ({ ...product }));

    loaded.value = true;
});

// After saving, users who may open the supplier go to its page. Without
// suppliers.show that page is a 403, so they go to the suppliers list (or
// home without suppliers.list) with a success toast instead.
function leaveAfterSave(id, message) {
    if (auth.can('suppliers.show')) {
        router.push(routeUrl('suppliers.show', id));
        return;
    }

    notifications.push({ type: 'success', message });
    router.push(auth.can('suppliers.list') ? routeUrl('suppliers.list') : { name: 'home' });
}

// Both modes go through the JSON API; on success we route to the supplier.
async function submit() {
    if (processing.value) {
        return;
    }

    processing.value = true;
    errors.value = {};

    const payload = {
        name: form.name,
        is_inland: form.is_inland,
        // Outland suppliers may have no Unique ID; send null, not ''.
        unique_id: form.unique_id.trim() === '' ? null : form.unique_id.trim(),
        company_name: form.company_name,
        vat_nr: form.vat_nr,
        address: form.address,
        email: form.email,
        phone: form.phone,
        product_ids: products.value.filter((product) => product.enabled).map((product) => product.id),
    };

    if (canEditDueDate.value) {
        payload.due_days_type = form.due_days_type;
        payload.due_days = isImmediate.value ? null : form.due_days;
    }

    try {
        if (isEdit) {
            await api.put(`/suppliers/suppliers/${supplierId}`, payload);
            leaveAfterSave(supplierId, `Supplier "${form.name}" was updated.`);
        } else {
            const { data } = await api.post('/suppliers/suppliers', payload);
            leaveAfterSave(castMutation(data).id, `Supplier "${form.name}" was created.`);
        }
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

const cancelTo = isEdit && auth.can('suppliers.show') ? routeUrl('suppliers.show', supplierId) : routeUrl('suppliers.list');
</script>

<template>
    <AppLayout :title="isEdit ? 'Edit supplier' : 'New supplier'">
        <form class="space-y-6" @submit.prevent="submit">
            <FullWidthBox title="Supplier details" :collapsible="false">
                <div class="grid grid-cols-1 gap-4 md:grid-cols-2">
                    <InputText v-model="form.name" label="Name *" :error="errors.name" />
                    <InputText v-model="form.unique_id" :label="form.is_inland ? 'Unique ID *' : 'Unique ID (optional for outland)'" :error="errors.unique_id" />
                    <InputText v-model="form.company_name" label="Company name" :error="errors.company_name" />
                    <InputText v-model="form.vat_nr" label="VAT number" :error="errors.vat_nr" />
                    <InputText v-model="form.email" type="email" label="Email" :error="errors.email" />
                    <InputText v-model="form.phone" label="Phone" :error="errors.phone" />
                </div>

                <div class="mt-4 grid grid-cols-2 gap-3 sm:max-w-md">
                    <NiceCheckbox v-model="form.is_inland" label="Inland" :error="errors.is_inland" />
                </div>

                <div class="mt-4">
                    <Textarea v-model="form.address" label="Address" :error="errors.address" />
                </div>
            </FullWidthBox>

            <FullWidthBox title="Bill due date" :collapsible="false">
                <div class="grid grid-cols-1 gap-4 md:grid-cols-2">
                    <Select
                        v-model="form.due_days_type"
                        label="Type"
                        :options="dueDaysTypeOptions"
                        :placeholder="null"
                        :disabled="! canEditDueDate"
                        :error="errors.due_days_type"
                    />
                    <InputNumber
                        v-model="form.due_days"
                        label="Number of days"
                        :disabled="! canEditDueDate || isImmediate"
                        :error="errors.due_days"
                    />
                </div>
                <p v-if="! canEditDueDate" class="mt-2 text-xs text-gray-500">You don't have permission to change the bill due date.</p>
            </FullWidthBox>

            <FullWidthBox :title="`Products (${enabledCount} enabled)`" :collapsible="false">
                <div class="mb-3 flex flex-wrap items-center gap-3">
                    <input
                        v-model="productFilter"
                        type="search"
                        placeholder="Filter products…"
                        class="w-64 rounded border border-gray-300 px-2 py-1.5 text-sm focus:border-red-500 focus:ring-1 focus:ring-red-500"
                    >
                    <button type="button" class="text-sm text-blue-600 hover:underline" @click="setVisibleProducts(true)">Enable all</button>
                    <button type="button" class="text-sm text-blue-600 hover:underline" @click="setVisibleProducts(false)">Disable all</button>
                </div>

                <p v-if="products.length === 0" class="text-sm text-gray-500">No products found.</p>
                <div v-else class="grid grid-cols-1 gap-x-6 gap-y-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                    <label
                        v-for="product in visibleProducts"
                        :key="product.id"
                        class="flex cursor-pointer items-center gap-2 rounded px-2 py-1 text-sm hover:bg-gray-50"
                    >
                        <input v-model="product.enabled" type="checkbox" class="h-4 w-4 rounded border-gray-300 text-red-600 focus:ring-red-500">
                        <span :class="product.enabled ? 'font-medium text-gray-900' : 'text-gray-600'">{{ product.name }}</span>
                    </label>
                </div>
                <p v-if="errors.product_ids" class="mt-2 text-xs text-red-600">{{ errors.product_ids }}</p>
            </FullWidthBox>

            <footer class="flex items-center justify-end gap-3 rounded-lg border border-gray-200 bg-white px-6 py-3 shadow-lg">
                <RouterLink :to="cancelTo" class="inline-block rounded border border-gray-300 bg-white px-4 py-1.5 text-sm hover:bg-gray-50">
                    Cancel
                </RouterLink>
                <Button type="submit" variant="primary" :disabled="processing || ! loaded">
                    {{ processing ? 'Saving…' : (isEdit ? 'Update supplier' : 'Create supplier') }}
                </Button>
            </footer>
        </form>
    </AppLayout>
</template>
