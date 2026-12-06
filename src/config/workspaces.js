/**
 * Workspaces + navigation for the SPA — mirrors the platform's
 * config/workspaces.php. The sidebar is built by filtering these by the
 * current user's permissions (from /me): each item shows when the user holds
 * its `can` permission (a string, or an array meaning "any of these") or any of
 * its `canAny` permissions (admins see all).
 *
 * `to` values are SPA router paths. Some routes are not migrated yet, so their
 * links resolve to the NotFound page until the page exists.
 *
 * A `groups` entry of `{ separator: true }` renders a horizontal line in the
 * sidebar, letting you split a workspace's groups into sections. Separators
 * that would end up at the top/bottom or back-to-back (after permission
 * filtering hides neighbouring groups) are dropped automatically.
 */
export const workspaces = [
    {
        key: 'crm',
        label: 'CRM',
        can: 'workspaces.crm',
        home: '/',
        groups: [
            {
                label: 'Departures',
                items: [
                    { label: 'Departure Info', to: '/departures/overview', can: 'departureInfo.overview' },
                    { label: 'All Departures', to: '/departures', can: 'departureInfo.list' },
                ],
            },
            {
                label: 'Work Schedule',
                items: [
                    { label: 'Work Schedule', to: '/users/work-schedule', can: 'workSchedule.list' },
                ],
            },
            {
                label: 'New Announcement',
                items: [
                    { label: 'New Announcement', to: '/announcements/create', can: 'announcements.create' },
                ],
            },
            {
                label: 'New Support Ticket',
                items: [
                    { label: 'New Support Ticket', to: '/support/create', can: 'supportTickets.create' },
                ],
            },
            {
                label: 'Tasks',
                items: [
                    { label: 'All Tasks', to: '/tasks', can: 'tasks.list' },
                    { label: 'Dashboard', to: '/tasks/dashboard', can: 'tasks.dashboard' },
                    { label: 'New Task', to: '/tasks/create', can: 'tasks.create' },
                ],
            },
            {
                label: 'Requests',
                items: [
                    { label: 'Dashboard', to: '/requests/dashboard', canAny: ['simpleTasks.dashboard'] },
                    { label: 'My Follow-ups', to: '/requests/follow-ups', canAny: ['simpleTasks.receive', 'simpleTasks.list', 'simpleTasks.listAll'] },
                    { label: 'All Requests', to: '/requests', canAny: ['simpleTasks.list', 'simpleTasks.listAll'] },
                    { label: 'Completed', to: '/requests/completed', canAny: ['simpleTasks.receive', 'simpleTasks.list', 'simpleTasks.listAll'] },
                    { label: 'Sales Report', to: '/requests/report', can: 'simpleTasks.reports' },
                    { label: 'Review Old Requests', to: '/requests/review', can: 'simpleTasks.reports' },
                    { label: 'New Request', to: '/requests/create', can: 'simpleTasks.create' },
                ],
            },
            {
                label: 'Assistant',
                items: [
                    { label: 'Assistant', to: '/assistant', can: 'aiChat.use' },
                ],
            },
            { separator: true },
            {
                label: 'Invoices',
                items: [
                    { label: 'Invoices', to: '/customers/invoices', can: ['customerInvoices.listAll', 'customerInvoices.listOwn'] },
                ],
            },
            {
                label: 'Due Invoices',
                items: [
                    { label: 'Invoices', to: '/customers/invoices/due', canAny: ['customerInvoices.listAllDue', 'customerInvoices.listOwnDue'] },
                ],
            },
            {
                label: 'Due Bills',
                items: [
                    { label: 'Bills', to: '/suppliers/bills/due', canAny: ['supplierBills.listAllDue', 'supplierBills.listOwnDue'] },
                ],
            },
            {
                label: 'Pro Invoices',
                items: [
                    { label: 'Pro Invoices', to: '/customers/pro-invoices', can: 'customerProInvoices.list' },
                    { label: 'AQP Invoices', to: '/customers/aqp-invoices', can: 'aqpInvoices.list' },
                    { label: 'AQP Departments Excel', to: '/customers/aqp-invoices/departments-excel', can: 'aqpInvoices.create' },
                    { label: 'AQP Invoice Prints', to: '/customers/aqp-prints', canAny: ['aqpPrints.list', 'aqpPrints.create'] },
                    { label: 'Protokolimi', to: '/customers/aqp-protocols', canAny: ['aqpProtocols.list', 'aqpProtocols.upload'] },
                ],
            },
            {
                label: 'Credit Notes',
                items: [
                    { label: 'Credit Notes', to: '/customers/credit-notes', canAny: ['customerCreditNotes.listAll', 'customerCreditNotes.listOwn'] },
                ],
            },
            {
                label: 'My Invoices Report',
                items: [
                    { label: 'My Invoices Report', to: '/customers/invoices/my-report', canAny: ['customerInvoices.reports', 'customerInvoices.reportsOwn'] },
                ],
            },
            {
                label: 'Customers',
                items: [
                    { label: 'Customers List', to: '/customers/customers', can: 'customers.list' },
                    { label: 'New Customer', to: '/customers/customers/create', can: 'customers.create' },
                    { label: 'Merge Customers', to: '/customers/customers/merge', can: 'customers.merge' },
                    { label: 'All Invoices', to: '/customers/invoices', canAny: ['customerInvoices.listAll', 'customerInvoices.listOwn'] },
                    { label: 'Pro Invoices', to: '/customers/pro-invoices', can: 'customerProInvoices.list' },
                    { label: 'AQP Invoices', to: '/customers/aqp-invoices', can: 'aqpInvoices.list' },
                    { label: 'AQP Departments Excel', to: '/customers/aqp-invoices/departments-excel', can: 'aqpInvoices.create' },
                    { label: 'AQP Invoice Prints', to: '/customers/aqp-prints', canAny: ['aqpPrints.list', 'aqpPrints.create'] },
                    { label: 'Protokolimi', to: '/customers/aqp-protocols', canAny: ['aqpProtocols.list', 'aqpProtocols.upload'] },
                    { label: 'Due Invoices', to: '/customers/invoices/due', canAny: ['customerInvoices.listAllDue', 'customerInvoices.listOwnDue'] },
                    { label: 'Credit Notes', to: '/customers/credit-notes', canAny: ['customerCreditNotes.listAll', 'customerCreditNotes.listOwn'] },
                    { label: 'Payments', to: '/customers/payments', canAny: ['customerPayments.viewAll', 'customerPayments.viewOwn'] },
                    { label: 'Online Payments', to: '/customers/online-payments', can: 'onlinePayments.generate' },
                    { label: 'Reimbursements', to: '/customers/refunds', can: 'customerRefunds.list' },
                    { label: 'Financial Credit Notes', to: '/customers/gift-cards', can: 'customerGiftCards.list' },
                    { label: 'Reconciliations', to: '/customers/reconciliations', can: 'customerReconciliations.list' },
                    { label: 'Transaction Links', to: '/customers/transaction-links', can: 'customerTransactionsLinks.list' },
                ],
            },
            {
                label: 'Suppliers',
                items: [
                    { label: 'All Suppliers', to: '/suppliers', can: 'suppliers.list' },
                    { label: 'New Supplier', to: '/suppliers/create', can: 'suppliers.create' },
                    { label: 'Due Bills', to: '/suppliers/bills/due', canAny: ['supplierBills.listAllDue', 'supplierBills.listOwnDue'] },
                ],
            },
            { separator: true },
            {
                label: 'Static Offers',
                items: [
                    { label: 'All Offers', to: '/offers', can: 'staticOffers.list' },
                    { label: 'New Offer', to: '/offers/create', can: 'staticOffers.create' },
                ],
            },
            {
                label: 'Packages',
                items: [
                    { label: 'Package Search', to: '/packages/search', can: 'packagePrices.search' },
                    { label: 'Hotel Contracts', to: '/packages/contracts', can: 'hotelContracts.list' },
                    { label: 'Stop Sales', to: '/packages/stop-sales', can: 'hotelContracts.list' },
                    { label: 'Charters', to: '/packages/charters', can: 'packageCharters.list' },
                    { label: 'Transfers', to: '/packages/transfers', can: 'packageTransfers.list' },
                ],
            },

            {
                label: 'Travelers',
                items: [
                    { label: 'All Travelers', to: '/customers/travelers', can: 'persons.list' },
                    { label: 'New Traveler', to: '/customers/travelers/create', can: 'persons.create' },
                    { label: 'Suggested Links', to: '/link-suggestions', can: 'linkSuggestions.review' },
                ],
            },
            {
                label: 'Destinations',
                items: [
                    { label: 'All Destinations', to: '/destinations', can: 'destinations.list' },
                    { label: 'New Destination', to: '/destinations/create', can: 'destinations.create' },
                    { label: 'Parent Destinations', to: '/parent-destinations', can: 'parentDestinations.list' },
                    { label: 'New Parent Destination', to: '/parent-destinations/create', can: 'parentDestinations.create' },
                ],
            },
            {
                label: 'Charter Flights',
                items: [
                    { label: 'Charter Flights', to: '/flight-search', can: 'charterFlights.search' },
                ],
            },
            {
                label: 'Hotels',
                items: [
                    { label: 'List', to: '/hotels', can: 'hotels.list' },
                    { label: 'Create', to: '/hotels/create', can: 'hotels.create' },
                ],
            },
            {
                label: 'Online Credentials',
                items: [
                    { label: 'All Credentials', to: '/online-credentials', can: 'onlineSystemCredentials.list' },
                ],
            },
            {
                label: 'Messages',
                items: [
                    { label: 'All Messages', to: '/messages', can: 'messages.list' },
                    { label: 'New Message', to: '/messages/create', can: 'messages.create' },
                ],
            },
            {
                label: 'Announcements',
                items: [
                    { label: 'All Announcements', to: '/announcements', can: 'announcements.list' },
                    { label: 'New Announcement', to: '/announcements/create', can: 'announcements.create' },
                ],
            },
            {
                label: 'Support',
                items: [
                    { label: 'Support Tickets', to: '/support', can: 'supportTickets.list' },
                    { label: 'New Ticket', to: '/support/create', can: 'supportTickets.create' },
                ],
            },
        ],
    },
    {
        key: 'hr',
        label: 'HR',
        can: 'workspaces.hr',
        home: '/',
        groups: [
            {
                label: 'Assistant',
                items: [
                    { label: 'Assistant', to: '/assistant', can: 'aiChat.use' },
                ],
            },
            {
                label: 'Users',
                items: [
                    { label: 'Users', to: '/users/users', can: 'users.list' },
                    { label: 'New User', to: '/users/users/create', can: 'users.create' },
                    { label: 'Activity Logs', to: '/users/activity-logs', can: 'users.logs' },
                ],
            },
            {
                label: 'User Roles',
                items: [
                    { label: 'Roles', to: '/users/roles', can: 'userRoles.list' },
                    { label: 'New Role', to: '/users/roles/create', can: 'userRoles.create' },
                ],
            },
            {
                label: 'User Permissions',
                items: [
                    { label: 'Permissions', to: '/users/permissions', can: 'userPermissions.list' },
                    { label: 'New Permission', to: '/users/permissions/create', can: 'userPermissions.create' },
                ],
            },
            {
                label: 'Payroll',
                items: [
                    { label: 'Payroll', to: '/users/payroll', can: 'payrolls.list' },
                    { label: 'Employees', to: '/users/employees', can: 'employees.list' },
                    { label: 'New Employee', to: '/users/employees/create', can: 'employees.create' },
                    { label: 'Employee Bonus Calculation', to: '/finance/reports/employee-bonus-calculation', can: 'bonuses.list' },
                ],
            },
            {
                label: 'Vacations',
                items: [
                    { label: 'All Requests', to: '/users/vacations', can: 'vacation.viewAllUsers' },
                    { label: 'Apply for Vacation', to: '/users/vacations/apply', can: 'vacations.applyForm' },
                    { label: 'Report', to: '/users/vacations/report', can: 'vacations.report' },
                    { label: 'Official Holidays', to: '/users/official-holidays', can: 'officialHolidays.list' },
                ],
            },
            {
                label: 'Messages',
                items: [
                    { label: 'All Messages', to: '/messages', can: 'messages.list' },
                    { label: 'New Message', to: '/messages/create', can: 'messages.create' },
                ],
            },
            {
                label: 'Work Schedule',
                items: [
                    { label: 'Work Schedule', to: '/users/work-schedule', can: 'workSchedule.calendar' },
                    { label: 'Edit Work Schedule', to: '/users/work-schedule/edit', can: 'workSchedule.index' },
                ],
            },
        ],
    },
    {
        key: 'finance',
        label: 'Finance',
        can: 'workspaces.finance',
        home: '/',
        groups: [
            {
                label: 'Assistant',
                items: [
                    { label: 'Assistant', to: '/assistant', can: 'aiChat.use' },
                ],
            },
            {
                label: 'Accounts',
                items: [
                    { label: 'All Accounts', to: '/finance/accounts', can: 'accounts.list' },
                    { label: 'Account Types', to: '/finance/accounts/types', can: 'accounts.types' },
                    { label: 'Mapping', to: '/finance/accounts/mapping', can: 'accounts.mapping' },
                ],
            },
            { separator: true },
            {
                // Mirrors the "Reports" list on the Finance dashboard
                // (pages/Dashboards/FinanceDashboard.vue) — same links, labels
                // and permission slugs.
                label: 'Reports',
                items: [
                    { label: 'Chart of Accounts', to: '/finance/reports/chart-of-accounts', can: 'financeReports.chartOfAccounts' },
                    { label: 'Customer Invoices Report', to: '/finance/reports/customer-invoices', can: 'customerInvoices.reports' },
                    { label: 'Accounts Receivable', to: '/finance/reports/accounts-receivable', can: 'financeReports.accountsReceivable' },
                    { label: 'Accounts Payable', to: '/finance/reports/accounts-payable', can: 'financeReports.accountsPayable' },
                    { label: '4000 vs 5000', to: '/finance/reports/4000-vs-5000', can: 'financeReports.accountComparison' },
                    { label: 'Sales Book (Libri i Shitjes)', to: '/finance/reports/sales-book', can: 'financeReports.salesBook' },
                    { label: 'Purchases Book (Libri i Blerjeve)', to: '/finance/reports/purchases-book', can: 'financeReports.purchasesBook' },
                    { label: 'Balance Sheet', to: '/finance/reports/balance-sheet', can: 'financeReports.balanceSheet' },
                    { label: 'Trial Balance', to: '/finance/reports/trial-balance', can: 'financeReports.trialBalance' },
                    { label: 'Financial Statements', to: '/finance/reports/financial-statements', can: 'financeReports.financialStatements' },
                    { label: 'AQP CutOff Report', to: '/finance/reports/aqp-cutoff', can: 'financeReports.aqpCutOff' },
                    { label: 'Fiscal Years', to: '/finance/fiscal-years', can: 'fiscalYears.list' },
                    { label: 'Employee Bonus Calculation', to: '/finance/reports/employee-bonus-calculation', can: 'bonuses.list' },
                ],
            },
            { separator: true },
            {
                label: 'Customers',
                items: [
                    { label: 'All Customers', to: '/customers/customers', can: 'customers.list' },
                    { label: 'New Customer', to: '/customers/customers/create', can: 'customers.create' },
                    { label: 'Merge Customers', to: '/customers/customers/merge', can: 'customers.merge' },
                    { label: 'All Invoices', to: '/customers/invoices', canAny: ['customerInvoices.listAll', 'customerInvoices.listOwn'] },
                    { label: 'Pro Invoices', to: '/customers/pro-invoices', can: 'customerProInvoices.list' },
                    { label: 'AQP Invoices', to: '/customers/aqp-invoices', can: 'aqpInvoices.list' },
                    { label: 'AQP Departments Excel', to: '/customers/aqp-invoices/departments-excel', can: 'aqpInvoices.create' },
                    { label: 'AQP Invoice Prints', to: '/customers/aqp-prints', canAny: ['aqpPrints.list', 'aqpPrints.create'] },
                    { label: 'Protokolimi', to: '/customers/aqp-protocols', canAny: ['aqpProtocols.list', 'aqpProtocols.upload'] },
                    { label: 'Due Invoices', to: '/customers/invoices/due', canAny: ['customerInvoices.listAllDue', 'customerInvoices.listOwnDue'] },
                    { label: 'Credit Notes', to: '/customers/credit-notes', canAny: ['customerCreditNotes.listAll', 'customerCreditNotes.listOwn'] },
                    { label: 'Financial Credit Notes', to: '/customers/gift-cards', can: 'customerGiftCards.list' },
                    { label: 'Payments', to: '/customers/payments', canAny: ['customerPayments.viewAll', 'customerPayments.viewOwn'] },
                    { label: 'Payments for Approval', to: '/customers/payments/for-approval', can: 'customerPayments.approve' },
                    { label: 'Online Payments', to: '/customers/online-payments', can: 'onlinePayments.generate' },
                    { label: 'Reimbursements', to: '/customers/refunds', can: 'customerRefunds.list' },
                    { label: 'Reconciliations', to: '/customers/reconciliations', can: 'customerReconciliations.list' },
                    { label: 'Customer Transaction Links', to: '/customers/transaction-links', can: 'customerTransactionsLinks.list' },
                ],
            },
            {
                label: 'Suppliers',
                items: [
                    { label: 'All Suppliers', to: '/suppliers', can: 'suppliers.list' },
                    { label: 'New Supplier', to: '/suppliers/create', can: 'suppliers.create' },
                    { label: 'Export', to: '/suppliers/export', can: 'suppliers.export' },
                    { label: 'Bills', to: '/suppliers/bills', can: 'supplierBills.list' },
                    { label: 'Due Bills', to: '/suppliers/bills/due', canAny: ['supplierBills.listAllDue', 'supplierBills.listOwnDue'] },
                    { label: 'Credit Notes', to: '/suppliers/credit-notes', can: 'supplierCreditNotes.list' },
                    { label: 'Deposits', to: '/suppliers/deposits', can: 'supplierDeposits.list' },
                    { label: 'Payments', to: '/suppliers/payments', can: 'supplierPayments.list' },
                    { label: 'Gift Cards', to: '/suppliers/gift-cards', can: 'supplierGiftCards.list' },
                    { label: 'Reimbursements', to: '/suppliers/refunds', can: 'supplierRefunds.list' },
                    { label: 'Reconciliations', to: '/suppliers/reconciliations', can: 'supplierReconciliations.list' },
                    { label: 'Transaction Links', to: '/suppliers/transaction-links', can: 'supplierTransactionsLinks.list' },
                ],
            },
            {
                label: 'Online Credentials',
                items: [
                    { label: 'All Credentials', to: '/online-credentials', can: 'onlineSystemCredentials.list' },
                ],
            },
            {
                label: 'Payment Methods',
                items: [
                    { label: 'All Payment Methods', to: '/finance/payment-methods', can: 'paymentMethods.list' },
                    { label: 'New Payment Method', to: '/finance/payment-methods/create', can: 'paymentMethods.create' },
                ],
            },
            {
                label: 'Journals',
                items: [
                    { label: 'All Journals', to: '/finance/journals', can: 'journals.list' },
                    { label: 'New Journal', to: '/finance/journals/create', can: 'journals.create' },
                ],
            },
            {
                label: 'Account Transfers',
                items: [
                    { label: 'All Transfers', to: '/finance/account-transfers', can: 'accountTransfers.list' },
                    { label: 'New Transfer', to: '/finance/account-transfers/create', can: 'accountTransfers.create' },
                ],
            },
            {
                label: 'Petty Cash',
                items: [
                    { label: 'Transfers List', to: '/finance/petty-cash', can: 'pettyCash.list' },
                    { label: 'Daily Cash to Petty Cash', to: '/finance/petty-cash/deposit', can: 'pettyCash.deposit' },
                    { label: 'Bank to Petty Cash', to: '/finance/petty-cash/deposit-from-bank', can: 'pettyCash.depositFromBank' },
                ],
            },
            {
                label: 'Z-Reports',
                items: [
                    { label: 'All Z-Reports', to: '/finance/z-reports', can: 'zReports.list' },
                    { label: 'New Z-Report', to: '/finance/z-reports/create', can: 'zReports.create' },
                ],
            },
            {
                label: 'Bank Deposits',
                items: [
                    { label: 'All Bank Deposits', to: '/finance/bank-deposits', can: 'bankDeposits.list' },
                    { label: 'New Bank Deposit', to: '/finance/bank-deposits/create', can: 'bankDeposits.create' },
                ],
            },
            {
                label: 'Barazimi i Bankave',
                items: [
                    { label: 'All Bank Reconciliations', to: '/finance/bank-reconciliation', can: 'bankStatements.list' },
                    { label: 'Import Bank Statement', to: '/finance/bank-reconciliation/import', can: 'bankStatements.create' },
                ],
            },
            {
                label: 'Barazimi i Kartelave',
                items: [
                    { label: 'All Card Reconciliations', to: '/finance/card-reconciliation', can: 'bankStatements.list' },
                    { label: 'Import Card Statement', to: '/finance/card-reconciliation/import', can: 'bankStatements.create' },
                ],
            },
            {
                label: 'BSP',
                items: [
                    { label: 'Create Payment', to: '/finance/bsp-sync', can: 'supplierPayments.create' },
                    { label: 'Operational Calendar', to: '/finance/bsp-operational-calendar', can: 'bspOperationalCalendar.view' },
                    { label: 'Import (update) Operational Calendar', to: '/finance/bsp-operational-calendar/import', can: 'bspOperationalCalendar.import' },
                ],
            },
            {
                label: 'Expenses',
                items: [
                    { label: 'All Expenses', to: '/finance/expenses', can: 'expenses.list' },
                    { label: 'New Expense', to: '/finance/expenses/create', can: 'expenses.create' },
                ],
            },
            {
                label: 'Tax Types',
                items: [
                    { label: 'All Tax Types', to: '/finance/tax-types', can: 'taxTypes.list' },
                    { label: 'New Tax Type', to: '/finance/tax-types/create', can: 'taxTypes.create' },
                ],
            },
            {
                label: 'Emails',
                items: [
                    { label: 'Sent Emails', to: '/sent-emails', can: 'sentEmails.list' },
                ],
            },
            {
                label: 'Messages',
                items: [
                    { label: 'All Messages', to: '/messages', can: 'messages.list' },
                    { label: 'New Message', to: '/messages/create', can: 'messages.create' },
                ],
            },
        ],
    },
    {
        key: 'administration',
        label: 'Administration',
        can: 'workspaces.administration',
        home: '/',
        groups: [
            {
                label: 'AI Chat',
                items: [
                    { label: 'Conversations', to: '/ai-chat/conversations', can: 'aiChat.conversations' },
                    { label: 'Instructions', to: '/ai-chat/instructions', can: 'aiChat.instructions' },
                    { label: 'Bot Instructions', to: '/ai-chat/bot-instructions', can: 'aiChat.instructions' },
                    { label: 'Offer Instructions', to: '/ai-chat/offer-instructions', can: 'aiChat.instructions' },
                ],
            },
            {
                label: 'Reports',
                items: [
                    { label: 'Count Invoices', to: '/statistics/count-invoices', can: 'statistics.countInvoices' },
                    { label: 'Sales with SVC', to: '/statistics/sales-with-svc', can: 'statistics.salesWithSvc' },
                    { label: 'Days Before Event', to: '/statistics/days-before-event', can: 'statistics.daysBeforeEventStats' },
                    { label: 'Employee Contribution', to: '/statistics/employee-contribution', can: 'statistics.employeeContribution' },
                    { label: 'Month Concentration', to: '/statistics/month-concentration', can: 'statistics.monthConcentrationSales' },
                    { label: 'Employee Ranking', to: '/statistics/ranking', can: 'statistics.ranking' },
                    { label: 'Customers', to: '/statistics/customers', can: 'statistics.customers' },
                    { label: 'All Counts', to: '/statistics/all-counts', can: 'statistics.allCounts' },
                    { label: 'Top Online Credentials', to: '/statistics/online-credentials', can: 'statistics.onlineCredentials' },
                ],
            },
            {
                label: 'Products',
                items: [
                    { label: 'All Products', to: '/products', can: 'products.list' },
                    { label: 'New Product', to: '/products/create', can: 'products.create' },
                ],
            },
            {
                label: 'Projects',
                items: [
                    { label: 'Active', to: '/customers/projects', can: 'customerProjects.list' },
                    { label: 'Finished', to: '/customers/projects/finished', can: 'customerProjects.finished' },
                    { label: 'Create', to: '/customers/projects/create', can: 'customerProjects.create' },
                ],
            },
            {
                label: 'Meal Types',
                items: [
                    { label: 'All Meal Types', to: '/meal-types', can: 'mealTypes.list' },
                    { label: 'New Meal Type', to: '/meal-types/create', can: 'mealTypes.create' },
                ],
            },
            {
                label: 'Countries',
                items: [
                    { label: 'All Countries', to: '/countries', can: 'countries.list' },
                ],
            },
            {
                label: 'Charter Flights',
                items: [
                    { label: 'Search Flights', to: '/flight-search', can: 'charterFlights.search' },
                    { label: 'Flight Destinations', to: '/flight-destinations', can: 'flights.search' },
                    { label: 'Travel Options', to: '/travel-options', can: 'flights.search' },
                ],
            },
        ]
    },
];

/**
 * Header account-dropdown links, permission-filtered like the platform's.
 */
export const userMenu = [
    { label: 'Notifications', to: '/users/notifications', can: 'userNotifications.list' },
    { label: 'Update password', to: '/users/password', can: 'users.editPassword' },
    { label: 'Apply for vacation', to: '/users/vacations/apply', can: 'vacations.applyForm' },
];
