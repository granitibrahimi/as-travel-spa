<script setup>
import { onMounted, reactive, ref } from 'vue';
import api from '../../helpers/api';
import { castResource } from '../../types/responses.js';
import AppLayout from '../../layouts/AppLayout.vue';
import FullWidthBox from '../../components/FullWidthBox.vue';
import StatCard from '../../components/StatCard.vue';
import Button from '../../components/Button.vue';
import Select from '../../components/Form/Select.vue';
import DatePicker from '../../components/Form/DatePicker.vue';
import Loader from '../../components/Loader.vue';
import { moneyByCurrency } from './requestFlow.js';

/**
 * Requests sales report: confirmed bookings and sales value, conversion by
 * intake period (Won / sales inquiries received, with how many are still
 * active), and lost reasons. Each inquiry counts once, however many offers
 * it had. Support requests, spam and old requests with an unknown outcome
 * are left out.
 */
const filters = reactive({ date_from: '', date_to: '', group: 'month' });
const report = ref(null);
const loading = ref(false);

async function load() {
    loading.value = true;
    try {
        const { data } = await api.get('/simple-tasks/report', { params: { ...filters, date_from: filters.date_from || undefined, date_to: filters.date_to || undefined } });
        report.value = castResource(data);
        filters.date_from = report.value.date_from;
        filters.date_to = report.value.date_to;
    } finally {
        loading.value = false;
    }
}

onMounted(load);

const pct = (value) => (value === null || value === undefined ? '—' : `${Number(value).toLocaleString('de-DE', { maximumFractionDigits: 1 })}%`);
const width = (count, total) => `${total ? Math.max(4, Math.round((count * 100) / total)) : 0}%`;
</script>

<template>
    <AppLayout title="Requests sales report" fluid>
        <FullWidthBox title="Requests sales report" :collapsible="false">
            <form class="mb-4 grid grid-cols-1 items-end gap-3 sm:grid-cols-4 lg:grid-cols-6" @submit.prevent="load">
                <DatePicker v-model="filters.date_from" label="From" />
                <DatePicker v-model="filters.date_to" label="To" />
                <Select v-model="filters.group" label="Intake period" :options="[{ value: 'month', label: 'Month' }, { value: 'week', label: 'Week' }]" :placeholder="null" />
                <div><Button type="submit" variant="primary" :disabled="loading">{{ loading ? 'Loading…' : 'Show' }}</Button></div>
            </form>

            <Loader v-if="! report" />

            <template v-else>
                <div class="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-5">
                    <StatCard label="Confirmed bookings" :value="report.bookings.count" sub="Won, confirmed in the range" accent />
                    <StatCard label="Sales value" :value="moneyByCurrency(report.bookings.sales_value)" sub="Of those bookings" />
                    <StatCard label="Inquiries received" :value="report.summary.received" :sub="`${report.summary.active} still active`" />
                    <StatCard label="Conversion" :value="pct(report.summary.conversion)" :sub="`${report.summary.won} won of ${report.summary.received}`" />
                    <StatCard label="Lost" :value="report.lost_total" sub="Completed as Lost in the range" />
                </div>

                <h3 class="mb-1 text-sm font-semibold uppercase text-gray-600">Conversion by intake period</h3>
                <p class="mb-2 text-xs text-gray-400">Sales inquiries received in each period. Conversion = Won ÷ received. Recent periods still have active inquiries, so their conversion can still go up.</p>
                <div class="mb-6 overflow-x-auto">
                    <table class="w-full border-collapse border border-gray-300 text-sm">
                        <thead>
                            <tr class="text-left text-xs uppercase text-gray-500">
                                <th class="border border-gray-300 px-2 py-2">Period</th>
                                <th class="border border-gray-300 px-2 py-2 text-right">Received</th>
                                <th class="border border-gray-300 px-2 py-2 text-right">Won</th>
                                <th class="border border-gray-300 px-2 py-2 text-right">Lost</th>
                                <th class="border border-gray-300 px-2 py-2 text-right">Still active</th>
                                <th class="border border-gray-300 px-2 py-2 text-right">Conversion</th>
                                <th class="border border-gray-300 px-2 py-2 text-right">Sales value (won)</th>
                            </tr>
                        </thead>
                        <tbody>
                            <tr v-if="! report.periods.length"><td colspan="7" class="border border-gray-300 px-2 py-4 text-center text-gray-400">No sales inquiries in this range.</td></tr>
                            <tr v-for="row in report.periods" :key="row.key">
                                <td class="border border-gray-300 px-2 py-2 font-medium">{{ row.label }}</td>
                                <td class="border border-gray-300 px-2 py-2 text-right">{{ row.received }}</td>
                                <td class="border border-gray-300 px-2 py-2 text-right text-green-700">{{ row.won }}</td>
                                <td class="border border-gray-300 px-2 py-2 text-right">{{ row.lost }}</td>
                                <td class="border border-gray-300 px-2 py-2 text-right" :class="row.active ? 'text-amber-700' : 'text-gray-400'">{{ row.active }}</td>
                                <td class="border border-gray-300 px-2 py-2 text-right font-medium">{{ pct(row.conversion) }}</td>
                                <td class="border border-gray-300 px-2 py-2 text-right">{{ moneyByCurrency(row.sales_value) }}</td>
                            </tr>
                        </tbody>
                    </table>
                </div>

                <div class="grid grid-cols-1 gap-6 lg:grid-cols-2">
                    <div>
                        <h3 class="mb-2 text-sm font-semibold uppercase text-gray-600">Lost reasons</h3>
                        <p v-if="! report.lost_reasons.length" class="text-sm text-gray-400">No lost inquiries in this range.</p>
                        <ul v-else class="space-y-2">
                            <li v-for="reason in report.lost_reasons" :key="reason.id" class="text-sm">
                                <div class="mb-0.5 flex justify-between"><span>{{ reason.name }}</span><span class="font-medium">{{ reason.count }}</span></div>
                                <div class="h-2 rounded bg-gray-100"><div class="h-2 rounded bg-gray-500" :style="{ width: width(reason.count, report.lost_total) }" /></div>
                            </li>
                        </ul>
                    </div>
                    <div>
                        <h3 class="mb-2 text-sm font-semibold uppercase text-gray-600">By agent</h3>
                        <table class="w-full border-collapse border border-gray-300 text-sm">
                            <thead>
                                <tr class="text-left text-xs uppercase text-gray-500">
                                    <th class="border border-gray-300 px-2 py-1.5">Agent</th>
                                    <th class="border border-gray-300 px-2 py-1.5 text-right">Received</th>
                                    <th class="border border-gray-300 px-2 py-1.5 text-right">Conversion</th>
                                    <th class="border border-gray-300 px-2 py-1.5 text-right">Bookings</th>
                                    <th class="border border-gray-300 px-2 py-1.5 text-right">Sales value</th>
                                    <th class="border border-gray-300 px-2 py-1.5 text-right">Lost</th>
                                </tr>
                            </thead>
                            <tbody>
                                <tr v-if="! report.agents.length"><td colspan="6" class="border border-gray-300 px-2 py-3 text-center text-gray-400">—</td></tr>
                                <tr v-for="row in report.agents" :key="row.user.id">
                                    <td class="border border-gray-300 px-2 py-1.5">{{ row.user.name }}</td>
                                    <td class="border border-gray-300 px-2 py-1.5 text-right">{{ row.received }}</td>
                                    <td class="border border-gray-300 px-2 py-1.5 text-right">{{ pct(row.conversion) }}</td>
                                    <td class="border border-gray-300 px-2 py-1.5 text-right">{{ row.bookings }}</td>
                                    <td class="border border-gray-300 px-2 py-1.5 text-right">{{ moneyByCurrency(row.sales_value) }}</td>
                                    <td class="border border-gray-300 px-2 py-1.5 text-right">{{ row.lost }}</td>
                                </tr>
                            </tbody>
                        </table>
                    </div>
                </div>

                <p class="mt-6 text-xs text-gray-400">
                    Not counted (received in the range): {{ report.excluded.support }} support requests, {{ report.excluded.spam }} spam,
                    {{ report.excluded.outcome_unknown }} old requests with an unknown outcome.
                </p>
            </template>
        </FullWidthBox>
    </AppLayout>
</template>
