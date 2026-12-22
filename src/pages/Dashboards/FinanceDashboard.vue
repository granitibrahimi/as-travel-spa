<script setup>
import { computed, onMounted, ref } from 'vue';
import { RouterLink } from 'vue-router';
import StatCard from '../../components/StatCard.vue';
import FullWidthBox from '../../components/FullWidthBox.vue';
import Loader from '../../components/Loader.vue';
import api from '../../helpers/api';
import { money } from '../../helpers/money';
import { routeUrl } from '../../helpers/route.js';
import { useAuthStore } from '../../stores/auth.js';

const auth = useAuthStore();

const reports = [
    { label: 'Chart of Accounts', to: routeUrl('financeReports.chartOfAccounts'), can: 'financeReports.chartOfAccounts' },
    { label: 'Customer Invoices Report', to: routeUrl('financeReports.customerInvoices'), can: 'customerInvoices.reports' },
    { label: 'Accounts Receivable', to: routeUrl('financeReports.accountsReceivable'), can: 'financeReports.accountsReceivable' },
    { label: 'Accounts Payable', to: routeUrl('financeReports.accountsPayable'), can: 'financeReports.accountsPayable' },
    { label: '4000 vs 5000', to: routeUrl('financeReports.accountComparison'), can: 'financeReports.accountComparison' },
    { label: 'Sales Book (Libri i Shitjes)', to: routeUrl('financeReports.salesBook'), can: 'financeReports.salesBook' },
    { label: 'Purchases Book (Libri i Blerjeve)', to: routeUrl('financeReports.purchasesBook'), can: 'financeReports.purchasesBook' },
    { label: 'Trial Balance', to: routeUrl('financeReports.trialBalance'), can: 'financeReports.trialBalance' },
    { label: 'Income Statement', to: routeUrl('financeReports.incomeStatement'), can: 'financeReports.incomeStatement' },
    { label: 'Balance Sheet', to: routeUrl('financeReports.balanceSheet'), can: 'financeReports.balanceSheet' },
    { label: 'Financial Statements', to: routeUrl('financeReports.financialStatements'), can: 'financeReports.financialStatements' },
    { label: 'AQP CutOff Report', to: routeUrl('financeReports.aqpCutOff'), can: 'financeReports.aqpCutOff' },
    { label: 'Nightly Checks', to: routeUrl('financeReports.nightlyChecks'), can: 'financeChecks.list' },
    { label: 'Fiscal Years', to: routeUrl('fiscalYears.list'), can: 'fiscalYears.list' },
    { label: 'Employee Bonus Calculation', to: routeUrl('financeReports.employeeBonusCalculation'), can: 'bonuses.list' },
];

const visibleReports = computed(() => reports.filter((report) => auth.can(report.can)));

const loading = ref(true);
const error = ref(null);
const metrics = ref(null);

onMounted(async () => {
    loading.value = true;
    error.value = null;

    try {
        const { data } = await api.get('/dashboards/finance');
        metrics.value = data.data;
    } catch {
        error.value = 'Could not load your dashboard right now.';
    } finally {
        loading.value = false;
    }
});
</script>

<template>
    <div class="space-y-6">
        <Loader v-if="loading" message="Loading your dashboard" />

        <p v-else-if="error" class="rounded border border-red-200 bg-red-50 p-4 text-sm text-red-700">
            {{ error }}
        </p>

        <div v-else-if="metrics" class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
            <RouterLink :to="routeUrl('customerPayments.forApproval')" class="relative block h-full transition-shadow hover:shadow-md">
                <svg class="absolute right-3 top-3 h-4 w-4 text-gray-400" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M13.5 6H5.25A2.25 2.25 0 003 8.25v10.5A2.25 2.25 0 005.25 21h10.5A2.25 2.25 0 0018 18.75V10.5m-10.5 6L21 3m0 0h-5.25M21 3v5.25" />
                </svg>
                <StatCard
                    class="h-full"
                    label="Not approved Cash and Cash B"
                    :value="metrics.not_approved_cash.count"
                    :sub="money(metrics.not_approved_cash.amount)"
                    animate
                />
            </RouterLink>
            <RouterLink :to="routeUrl('customerPayments.open')" class="relative block h-full transition-shadow hover:shadow-md">
                <svg class="absolute right-3 top-3 h-4 w-4 text-gray-400" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M13.5 6H5.25A2.25 2.25 0 003 8.25v10.5A2.25 2.25 0 005.25 21h10.5A2.25 2.25 0 0018 18.75V10.5m-10.5 6L21 3m0 0h-5.25M21 3v5.25" />
                </svg>
                <StatCard
                    class="h-full"
                    label="Open customer payments"
                    :value="metrics.unused_customer_payments"
                    animate
                />
            </RouterLink>
            <RouterLink :to="routeUrl('supplierPayments.open')" class="relative block h-full transition-shadow hover:shadow-md">
                <svg class="absolute right-3 top-3 h-4 w-4 text-gray-400" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M13.5 6H5.25A2.25 2.25 0 003 8.25v10.5A2.25 2.25 0 005.25 21h10.5A2.25 2.25 0 0018 18.75V10.5m-10.5 6L21 3m0 0h-5.25M21 3v5.25" />
                </svg>
                <StatCard
                    class="h-full"
                    label="Open supplier payments"
                    :value="metrics.unused_supplier_payments"
                    animate
                />
            </RouterLink>
            <RouterLink :to="routeUrl('customerInvoices.due')" class="relative block h-full transition-shadow hover:shadow-md">
                <svg class="absolute right-3 top-3 h-4 w-4 text-gray-400" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M13.5 6H5.25A2.25 2.25 0 003 8.25v10.5A2.25 2.25 0 005.25 21h10.5A2.25 2.25 0 0018 18.75V10.5m-10.5 6L21 3m0 0h-5.25M21 3v5.25" />
                </svg>
                <StatCard
                    class="h-full"
                    label="Due Invoices"
                    :value="metrics.due_invoices"
                    animate
                />
            </RouterLink>
            <RouterLink :to="routeUrl('supplierBills.due')" class="relative block h-full transition-shadow hover:shadow-md">
                <svg class="absolute right-3 top-3 h-4 w-4 text-gray-400" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M13.5 6H5.25A2.25 2.25 0 003 8.25v10.5A2.25 2.25 0 005.25 21h10.5A2.25 2.25 0 0018 18.75V10.5m-10.5 6L21 3m0 0h-5.25M21 3v5.25" />
                </svg>
                <StatCard
                    class="h-full"
                    label="Due Bills"
                    :value="metrics.due_bills ?? 0"
                    animate
                />
            </RouterLink>
            <RouterLink
                v-if="metrics.nightly_checks && auth.can('financeChecks.list')"
                :to="routeUrl('financeReports.nightlyChecks')"
                class="relative block h-full rounded-lg transition-shadow hover:shadow-md"
                :class="metrics.nightly_checks.errors ? 'ring-2 ring-red-400' : ''"
            >
                <svg class="absolute right-3 top-3 h-4 w-4 text-gray-400" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M13.5 6H5.25A2.25 2.25 0 003 8.25v10.5A2.25 2.25 0 005.25 21h10.5A2.25 2.25 0 0018 18.75V10.5m-10.5 6L21 3m0 0h-5.25M21 3v5.25" />
                </svg>
                <StatCard
                    class="h-full"
                    label="Nightly checks: errors"
                    :value="metrics.nightly_checks.errors"
                    :sub="`${metrics.nightly_checks.warnings} warnings · ${metrics.nightly_checks.date ?? ''}`"
                    animate
                />
            </RouterLink>
        </div>

        <FullWidthBox v-if="visibleReports.length" title="Reports" :collapsible="false">
            <ul class="divide-y divide-gray-200">
                <li v-for="report in visibleReports" :key="report.to">
                    <RouterLink :to="report.to" class="flex items-center justify-between px-1 py-2.5 text-sm text-gray-700 hover:text-red-600">
                        {{ report.label }}
                        <svg class="h-4 w-4 text-gray-400" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true">
                            <path stroke-linecap="round" stroke-linejoin="round" d="M9 5l7 7-7 7" />
                        </svg>
                    </RouterLink>
                </li>
            </ul>
        </FullWidthBox>
    </div>
</template>
