<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { RouterLink, useRoute, useRouter } from 'vue-router';
import { money } from '../../../helpers/money';
import api from '../../../helpers/api';
import { routeUrl } from '../../../helpers/route.js';
import { castPaginated, castResource } from '../../../types/responses.js';
import { openFileInNewTab } from '../../../helpers/download.js';
import { useNotificationsStore } from '../../../stores/notifications';
import AppLayout from '../../../layouts/AppLayout.vue';
import FullWidthBox from '../../../components/FullWidthBox.vue';
import Button from '../../../components/Button.vue';
import DateInput from '../../../components/Form/DateInput.vue';
import Loader from '../../../components/Loader.vue';

// Upload a scan of signed, protocoled invoices. The AI finds the invoices in
// it page by page; this page shows what was detected so it can be checked
// (fix a number, untick a row) before "OK, save" attaches each signed copy
// to its invoice.
const route = useRoute();
const router = useRouter();
const notifications = useNotificationsStore();

const fileInput = ref(null);
const uploading = ref(false);
const upload = ref(null);
const rows = ref([]);
const saving = ref(false);
const recent = ref(null);
let pollTimer = null;

const uploadId = computed(() => route.params.id ?? null);

function toRow(document) {
    return {
        ...document,
        include: Boolean(document.match),
        number: document.invoice_number ?? '',
        signed_on: document.signed_on ?? '',
        looking: false,
    };
}

async function load() {
    if (! uploadId.value) {
        upload.value = null;
        rows.value = [];
        const { data } = await api.get('/customers/aqp-protocols/uploads');
        recent.value = castPaginated(data);
        return;
    }

    const { data } = await api.get(`/customers/aqp-protocols/uploads/${uploadId.value}`);
    const fresh = castResource(data);
    const wasReady = upload.value?.status === 'ready';
    upload.value = fresh;

    if (fresh.status === 'ready' && ! wasReady) {
        rows.value = fresh.documents.map(toRow);
    }

    clearTimeout(pollTimer);
    if (fresh.status === 'processing') {
        pollTimer = setTimeout(load, 4000);
    }
}

onMounted(load);
onBeforeUnmount(() => clearTimeout(pollTimer));
watch(uploadId, () => {
    upload.value = null;
    load();
});

async function onFile(event) {
    const file = event.target.files?.[0];
    event.target.value = '';

    if (! file) {
        return;
    }

    uploading.value = true;

    try {
        const body = new FormData();
        body.append('file', file);
        const { data } = await api.post('/customers/aqp-protocols/uploads', body);
        router.push(routeUrl('aqpProtocols.uploadShow', data.data.id));
    } catch (error) {
        notifications.push({ type: 'error', message: error.response?.data?.errors?.file?.[0] ?? 'Could not upload the PDF.' });
    } finally {
        uploading.value = false;
    }
}

async function lookup(row) {
    if (row.number === (row.match?.gen_id ?? null) || ! row.number.trim()) {
        if (! row.number.trim()) {
            row.match = null;
            row.include = false;
        }
        return;
    }

    row.looking = true;

    try {
        const { data } = await api.get('/customers/aqp-protocols/invoice', { params: { number: row.number } });
        row.match = castResource(data).match;
        row.include = Boolean(row.match);
    } finally {
        row.looking = false;
    }
}

function viewPages(pages) {
    openFileInNewTab(`/customers/aqp-protocols/uploads/${upload.value.id}/pdf`, { config: { params: { pages: pages.join(',') } } });
}

const totalDiffers = (row) => row.match && row.total !== null && Math.abs(row.total - row.match.amount) >= 0.01;

const selected = computed(() => rows.value.filter((row) => row.include && row.match));

async function save() {
    if (saving.value || selected.value.length === 0) {
        return;
    }

    saving.value = true;

    try {
        const { data } = await api.post(`/customers/aqp-protocols/uploads/${upload.value.id}/save`, {
            documents: selected.value.map((row) => ({ pages: row.pages, invoice_number: row.match.gen_id, signed_on: row.signed_on || null })),
        });
        notifications.push({ type: 'success', message: `${castResource(data).saved} signed copies saved.` });
        router.push(routeUrl('aqpProtocols.list', { status: 'uploaded' }));
    } catch (error) {
        const errors = error.response?.data?.errors ?? {};
        notifications.push({ type: 'error', message: Object.values(errors)[0]?.[0] ?? 'Could not save.' });
    } finally {
        saving.value = false;
    }
}

const statusLabel = { processing: 'Reading…', ready: 'Waiting for check', failed: 'Failed', saved: 'Saved' };
</script>

<template>
    <AppLayout title="Upload signed scan" fluid>
        <FullWidthBox title="Upload signed scan" :collapsible="false">
            <template #actions>
                <Button size="sm" :href="routeUrl('aqpProtocols.list')" @click.prevent="router.push(routeUrl('aqpProtocols.list'))">Back to Protokolimi</Button>
            </template>

            <!-- Step 1: pick the PDF -->
            <template v-if="! uploadId">
                <p class="mb-4 text-sm text-gray-600">
                    Upload the scanned PDF with the signed and protocoled invoices. The AI finds each invoice in it and shows you
                    what it detected. Nothing is saved until you click <strong>OK, save</strong>.
                </p>
                <input ref="fileInput" type="file" accept="application/pdf,.pdf" class="hidden" @change="onFile">
                <Button variant="primary" :loading="uploading" @click="fileInput?.click()">Choose PDF and upload</Button>

                <h3 class="mb-2 mt-8 font-semibold">Recent uploads</h3>
                <Loader v-if="! recent" />
                <table v-else class="w-full border-collapse border border-gray-300 text-sm">
                    <thead>
                        <tr class="text-left text-xs uppercase text-gray-500">
                            <th class="border border-gray-300 px-2 py-2">File</th>
                            <th class="border border-gray-300 px-2 py-2 text-right" style="width: 80px;">Pages</th>
                            <th class="border border-gray-300 px-2 py-2" style="width: 150px;">Status</th>
                            <th class="border border-gray-300 px-2 py-2 text-right" style="width: 110px;">Saved</th>
                            <th class="border border-gray-300 px-2 py-2">Uploaded by</th>
                            <th class="border border-gray-300 px-2 py-2 whitespace-nowrap" style="width: 140px;">Uploaded at</th>
                        </tr>
                    </thead>
                    <tbody>
                        <tr v-if="recent.data.length === 0">
                            <td colspan="6" class="border border-gray-300 px-2 py-4 text-center text-gray-400">No uploads yet.</td>
                        </tr>
                        <tr v-for="item in recent.data" :key="item.id" class="hover:bg-gray-50">
                            <td class="border border-gray-300 px-2 py-2">
                                <RouterLink :to="routeUrl('aqpProtocols.uploadShow', item.id)" class="text-red-600 hover:underline">{{ item.original_name }}</RouterLink>
                            </td>
                            <td class="border border-gray-300 px-2 py-2 text-right">{{ item.pages_count }}</td>
                            <td class="border border-gray-300 px-2 py-2">{{ statusLabel[item.status] ?? item.status }}</td>
                            <td class="border border-gray-300 px-2 py-2 text-right">{{ item.documents_count }} / {{ item.detected_count }}</td>
                            <td class="border border-gray-300 px-2 py-2">{{ item.created_by ?? '—' }}</td>
                            <td class="border border-gray-300 px-2 py-2 whitespace-nowrap">{{ item.created_at }}</td>
                        </tr>
                    </tbody>
                </table>
            </template>

            <!-- Step 2: reading / overview -->
            <template v-else>
                <Loader v-if="! upload" />
                <template v-else>
                    <p class="mb-4 text-sm text-gray-600">
                        <strong>{{ upload.original_name }}</strong> · {{ upload.pages_count }} pages · uploaded {{ upload.created_at }}
                    </p>

                    <div v-if="upload.status === 'processing'" class="flex items-center gap-3 rounded border border-blue-200 bg-blue-50 p-4 text-sm text-blue-800">
                        <Loader /> The AI is reading the pages. This usually takes a minute; the page updates by itself.
                    </div>

                    <div v-else-if="upload.status === 'failed'" class="rounded border border-red-200 bg-red-50 p-4 text-sm text-red-800">
                        The PDF could not be read: {{ upload.error }}
                    </div>

                    <div v-else-if="upload.status === 'saved'" class="rounded border border-green-200 bg-green-50 p-4 text-sm text-green-800">
                        This scan was already saved.
                    </div>

                    <template v-else>
                        <p class="mb-3 text-sm">
                            Detected <strong>{{ rows.length }}</strong> invoice(s).
                            <span v-if="upload.skipped.length">Pages skipped (not an invoice): {{ upload.skipped.join(', ') }}.</span>
                            Check the list, fix a number if needed, untick what shouldn't be saved, then click OK.
                        </p>

                        <div class="overflow-x-auto">
                            <table class="w-full border-collapse border border-gray-300 text-sm">
                                <thead>
                                    <tr class="text-left text-xs uppercase text-gray-500">
                                        <th class="border border-gray-300 px-2 py-2 text-center" style="width: 40px;">Save</th>
                                        <th class="border border-gray-300 px-2 py-2" style="width: 90px;">Pages</th>
                                        <th class="border border-gray-300 px-2 py-2" style="width: 170px;">Invoice nr (read)</th>
                                        <th class="border border-gray-300 px-2 py-2">On the scan</th>
                                        <th class="border border-gray-300 px-2 py-2" style="width: 150px;">Signed on</th>
                                        <th class="border border-gray-300 px-2 py-2">Matched invoice</th>
                                        <th class="border border-gray-300 px-2 py-2">Check</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    <tr v-for="(row, index) in rows" :key="index" :class="{ 'bg-gray-50 text-gray-400': ! row.include }">
                                        <td class="border border-gray-300 px-2 py-2 text-center">
                                            <input v-model="row.include" type="checkbox" :disabled="! row.match">
                                        </td>
                                        <td class="border border-gray-300 px-2 py-2 whitespace-nowrap">
                                            {{ row.pages_label }}
                                            <button type="button" class="ml-1 text-xs text-red-600 hover:underline" @click="viewPages(row.pages)">View</button>
                                        </td>
                                        <td class="border border-gray-300 px-2 py-2">
                                            <input
                                                v-model="row.number"
                                                type="text"
                                                class="w-full rounded border border-gray-300 px-2 py-1 text-sm"
                                                placeholder="Type the number"
                                                @change="lookup(row)"
                                            >
                                        </td>
                                        <td class="border border-gray-300 px-2 py-2">
                                            <div>{{ row.customer ?? '—' }}</div>
                                            <div class="text-xs text-gray-500">{{ row.invoice_date ?? 'no date' }} · {{ row.total !== null ? money(row.total) : 'no total' }}</div>
                                        </td>
                                        <td class="border border-gray-300 px-2 py-2">
                                            <DateInput v-model="row.signed_on" />
                                        </td>
                                        <td class="border border-gray-300 px-2 py-2">
                                            <Loader v-if="row.looking" />
                                            <template v-else-if="row.match">
                                                <RouterLink
                                                    :to="row.match.type === 'aqp' ? routeUrl('aqpInvoices.show', row.match.id) : routeUrl('customerInvoices.show', row.match.id)"
                                                    target="_blank"
                                                    class="font-medium text-red-600 hover:underline"
                                                >{{ row.match.gen_id }}</RouterLink>
                                                <span class="ml-1 text-xs text-gray-500">{{ row.match.type === 'aqp' ? 'AQP' : 'Invoice' }}</span>
                                                <div class="text-xs text-gray-500">{{ row.match.customer }} · {{ row.match.on_date }} · {{ money(row.match.amount) }}</div>
                                            </template>
                                            <span v-else class="text-red-600">No invoice with this number</span>
                                        </td>
                                        <td class="border border-gray-300 px-2 py-2 text-xs">
                                            <div v-if="totalDiffers(row)" class="text-amber-700">Total differs ({{ money(row.total) }} on scan)</div>
                                            <div v-if="row.match?.has_document" class="text-amber-700">Has a signed copy already, it will be replaced</div>
                                            <div v-if="! row.signed" class="text-amber-700">No signature found</div>
                                            <div v-if="row.match && ! totalDiffers(row) && ! row.match.has_document && row.signed" class="text-green-700">OK</div>
                                        </td>
                                    </tr>
                                </tbody>
                            </table>
                        </div>

                        <div class="mt-4 flex justify-end">
                            <Button variant="primary" :loading="saving" :disabled="selected.length === 0" @click="save">
                                OK, save {{ selected.length }} signed {{ selected.length === 1 ? 'copy' : 'copies' }}
                            </Button>
                        </div>
                    </template>
                </template>
            </template>
        </FullWidthBox>
    </AppLayout>
</template>
