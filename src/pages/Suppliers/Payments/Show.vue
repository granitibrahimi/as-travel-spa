<script setup>
import { computed, onMounted, ref } from 'vue';
import { RouterLink, useRoute, useRouter } from 'vue-router';
import { money } from '../../../helpers/money';
import api from '../../../helpers/api';
import { routeUrl } from '../../../helpers/route.js';
import { castResource } from '../../../types/responses.js';
import { useAuthStore } from '../../../stores/auth';
import { useNotificationsStore } from '../../../stores/notifications.js';
import { DOCUMENT_ENTITY } from '../../../config/documentEntities.js';
import AppLayout from '../../../layouts/AppLayout.vue';
import FullWidthBox from '../../../components/FullWidthBox.vue';
import Loader from '../../../components/Loader.vue';
import SupplierDetails from '../../../components/SupplierDetails.vue';
import SupplierTransactionLinks from '../../../components/SupplierTransactionLinks.vue';
import ConfirmDialog from '../../../components/ConfirmDialog.vue';
import UnlinkConfirmDialog from '../../../components/UnlinkConfirmDialog.vue';
import DocumentsBox from '../../../components/DocumentsBox.vue';
import PaymentActions from './Actions.vue';

const route = useRoute();
const router = useRouter();
const auth = useAuthStore();
const notifications = useNotificationsStore();

const payment = ref(null);
const actionsOpen = ref(false);
const documentsBox = ref(null);

async function load() {
    const { data } = await api.get(`/suppliers/payments/${route.params.id}`);
    payment.value = castResource(data);
}

onMounted(load);

const toUnlink = ref(null);
const unlinking = ref(false);

const unlinkMessage = computed(() => toUnlink.value
    ? `This reverses ${toUnlink.value.reference ?? toUnlink.value.transaction_id} from this payment and restores its open amount.`
    : '');

async function confirmUnlink() {
    if (unlinking.value) {
        return;
    }

    unlinking.value = true;

    try {
        await api.delete(`/suppliers/transaction-links/${toUnlink.value.id}`);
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

// Unlinks everything the payment is connected to in one go (each bill / credit
// note gets its open amount back), so a heavily linked payment can be deleted.
// The payment may also be used inside a reconciliation without own links, so
// a partly used payment offers it too.
const canUnlinkAll = computed(() => auth.can('supplierTransactionsLinks.unlink')
    && Boolean(payment.value)
    && ((payment.value.links?.length ?? 0) > 0 || payment.value.open_amount !== payment.value.amount));

const confirmingUnlinkAll = ref(false);
const unlinkingAll = ref(false);

async function confirmUnlinkAll() {
    if (unlinkingAll.value) {
        return;
    }

    unlinkingAll.value = true;

    try {
        const { data } = await api.delete(`/suppliers/payments/${payment.value.id}/links`);
        confirmingUnlinkAll.value = false;
        notifications.push({ type: 'success', message: data?.message ?? 'All transactions were unlinked.' });
        await load();
    } catch (error) {
        notifications.push({
            type: 'error',
            message: error.response?.data?.message ?? 'Could not unlink the transactions.',
        });
    } finally {
        unlinkingAll.value = false;
    }
}

const rows = computed(() => payment.value ? [
    ['Amount', money(payment.value.amount)],
    ['Open amount', money(payment.value.open_amount)],
    ['Status', payment.value.status === 2
        ? 'Pending (paid on invoice create, waiting for finance approval)'
        : (payment.value.approved_by ? `Approved by ${payment.value.approved_by} on ${payment.value.approved_at}` : 'Approved')],
    ['Payment method', payment.value.payment_method],
    ['Date', payment.value.on_date],
    ['Transaction #', payment.value.transaction_nr],
    ['Reference', payment.value.reference],
    ['Created by', payment.value.user],
    ['Notes', payment.value.notes],
] : []);

function onDeleted() {
    router.push(payment.value.supplier ? routeUrl('suppliers.show', payment.value.supplier.id) : routeUrl('supplierPayments.list'));
}
</script>

<template>
    <AppLayout :title="payment ? `Payment ${payment.gen_id}` : 'Payment'" fluid>
        <Loader v-if="! payment" />
        <template v-else>
        <div class="grid grid-cols-1 gap-6 lg:grid-cols-[2fr_3fr]">
            <SupplierDetails :supplier="payment.supplier" />

            <FullWidthBox :title="`Payment ${payment.gen_id}`" :collapsible="false">
                <template #actions>
                    <button
                        type="button"
                        class="inline-flex h-8 w-8 items-center justify-center rounded border border-gray-300 bg-white text-gray-600 hover:bg-gray-50"
                        aria-label="Payment actions"
                        @click="actionsOpen = true"
                    >
                        <svg class="h-4 w-4" fill="currentColor" viewBox="0 0 24 24">
                            <circle cx="12" cy="5" r="1.8" />
                            <circle cx="12" cy="12" r="1.8" />
                            <circle cx="12" cy="19" r="1.8" />
                        </svg>
                    </button>
                </template>

                <table class="w-full border-collapse border border-gray-300 text-sm">
                    <tbody>
                        <tr v-for="[label, value] in rows" :key="label">
                            <th class="w-40 border border-gray-300 bg-gray-50 px-2 py-2 text-left font-medium text-gray-600">{{ label }}</th>
                            <td class="border border-gray-300 px-2 py-2 whitespace-pre-line">{{ value ?? '-' }}</td>
                        </tr>
                    </tbody>
                </table>

                <p v-if="payment.status === 2" class="mt-3 rounded bg-amber-50 px-3 py-2 text-sm text-amber-800">
                    This payment is pending. Someone from finance needs to approve it (Actions, Approve payment).
                </p>

                <template #footer>
                    <RouterLink :to="routeUrl('supplierPayments.list')" class="rounded border border-gray-300 px-3 py-1 text-sm hover:bg-gray-50">Back</RouterLink>
                </template>
            </FullWidthBox>
        </div>

        <FullWidthBox title="Linked transactions" :collapsible="false" class="mt-6">
            <template v-if="canUnlinkAll" #actions>
                <button
                    type="button"
                    class="rounded border border-red-200 bg-white px-3 py-1 text-sm text-red-600 hover:bg-red-50"
                    @click="confirmingUnlinkAll = true"
                >
                    Unlink all
                </button>
            </template>

            <SupplierTransactionLinks
                :links="payment.links ?? []"
                :total="payment.links_amount ?? 0"
                total-label="Unlinked balance"
                @unlink="toUnlink = $event"
            />
        </FullWidthBox>

        <DocumentsBox
            ref="documentsBox"
            :entity="DOCUMENT_ENTITY.SUPPLIER_PAYMENT"
            :id="payment.id"
            :can-manage="auth.can('supplierPayments.edit')"
            :can-view="auth.can('supplierPayments.show')"
            :show-add-button="false"
        />
        </template>

        <PaymentActions
            :payment="payment"
            :show="actionsOpen"
            :show-view-action="false"
            :show-add-document="true"
            @close="actionsOpen = false"
            @add-document="documentsBox?.openUpload()"
            @deleted="onDeleted"
            @approved="load"
        />

        <UnlinkConfirmDialog
            :link="toUnlink"
            party="supplier"
            :message="unlinkMessage"
            :processing="unlinking"
            @confirm="confirmUnlink"
            @cancel="toUnlink = null"
        />

        <ConfirmDialog
            :show="confirmingUnlinkAll"
            title="Unlink all transactions?"
            message="Every transaction linked to this payment is unlinked and gets its open amount back, and the payment becomes fully open again. Reconciliations this payment is used in are removed as a whole."
            confirm-label="Yes, unlink all"
            confirm-variant="danger"
            :processing="unlinkingAll"
            @confirm="confirmUnlinkAll"
            @cancel="confirmingUnlinkAll = false"
        />
    </AppLayout>
</template>
