import { Link, usePage } from '@inertiajs/react';
import {
    BarChart3,
    ClipboardList,
    LayoutGrid,
    MessageSquareText,
    Receipt,
    SlidersHorizontal,
    Smartphone,
    Store,
    Wallet,
    Warehouse,
} from 'lucide-react';
import AppLogo from '@/components/app-logo';
import { NavFooter } from '@/components/nav-footer';
import { NavGroups, NavMain } from '@/components/nav-main';
import type { NavGroup } from '@/components/nav-main';
import {
    Sidebar,
    SidebarContent,
    SidebarHeader,
} from '@/components/ui/sidebar';
import { useCurrentUrl } from '@/hooks/use-current-url';
import { isRtl, t } from '@/lib/i18n';
import { dashboard } from '@/routes';
import { index as activityIndex } from '@/routes/activity';
import { index as assignmentsIndex } from '@/routes/assignments';
import { index as bulkPurchasesIndex } from '@/routes/bulk-purchases';
import { index as collectionsIndex } from '@/routes/collections';
import { index as contactRequestsIndex } from '@/routes/contact-requests';
import { index as customersIndex } from '@/routes/customers';
import { index as deliveryRouteIndex } from '@/routes/delivery-route';
import { index as driverIndex } from '@/routes/driver';
import {
    create as expenseCreate,
    index as expensesIndex,
} from '@/routes/expenses';
import { index as driversIndex } from '@/routes/drivers';
import { create as orderCreate, index as ordersIndex } from '@/routes/orders';
import {
    bills as paymentBills,
    history as paymentHistory,
    index as paymentsIndex,
} from '@/routes/payments';
import { index as purchasePlanIndex } from '@/routes/purchase-plan';
import { index as ratesIndex } from '@/routes/rates';
import {
    daily as reportsDaily,
    index as reportsIndex,
    summary as reportsSummary,
} from '@/routes/reports';
import {
    accounts as accountSettlement,
    drivers as driverSettlement,
    trips as tripsIndex,
} from '@/routes/settlements';
import { index as allTripsIndex } from '@/routes/trips';
import { index as usersIndex } from '@/routes/users';
import { index as vendorPaymentsIndex } from '@/routes/vendor-payments';
import { index as vehiclesIndex } from '@/routes/vehicles';
import { index as vendorsIndex } from '@/routes/vendors';
import {
    daily as warehouseDaily,
    index as warehouseIndex,
    report as warehouseReport,
} from '@/routes/warehouse';
import { index as webhooksIndex } from '@/routes/webhooks';
import { index as whatsappIndex } from '@/routes/whatsapp';

/*
| The menu follows the working day from top to bottom:
| buy -> sell and send out -> collect money -> count stock, with
| Configuration (people, drivers, vehicles, integrations) last.
| Each heading opens to show its pages, and each person only sees
| the parts their role may open. Personal settings (profile,
| password, appearance) are in the account menu at the bottom.
*/

const warehouse: NavGroup = {
    title: t('Warehouse'),
    icon: Warehouse,
    items: [
        { title: t('Stock'), href: warehouseIndex() },
        { title: t('Daily stock report'), href: warehouseDaily() },
        { title: t('Overall stock report'), href: warehouseReport() },
        { title: t('Bulk purchase'), href: bulkPurchasesIndex() },
    ],
};

export function AppSidebar() {
    const { url, props } = usePage();
    const { can } = props.auth;
    const { isCurrentUrl, isCurrentOrParentUrl } = useCurrentUrl();
    const role = props.auth.user.role;
    // The accountant starts the day on the collection list.
    const home = !can.office
        ? driverIndex()
        : role === 'accountant'
          ? collectionsIndex()
          : dashboard();

    // Also lit on one customer's page and while adding or editing one.
    const customers = {
        title: t('Customers'),
        href: customersIndex(),
        isActive: isCurrentOrParentUrl(customersIndex()),
    };

    const orders: NavGroup = {
        title: t('Orders'),
        icon: ClipboardList,
        items: [
            { title: t('Create order'), href: orderCreate() },
            // Also lit while editing an order (/orders/1/edit).
            {
                title: t('All orders'),
                href: ordersIndex(),
                isActive:
                    isCurrentUrl(ordersIndex()) ||
                    /^\/orders\/\d+\/edit/.test(url),
            },
            // Who drives what today, and sending the orders out.
            { title: t('Trips & drivers'), href: assignmentsIndex() },
            // Every trip of every day: running or ended.
            { title: t('All trips'), href: allTripsIndex() },
            customers,
            // Which customer is visited first, second, third...
            { title: t('Delivery route'), href: deliveryRouteIndex() },
        ],
    };

    const vendors: NavGroup = {
        title: t('Vendors'),
        icon: Store,
        items: [
            // Also lit while adding or editing a vendor (/vendors/create, /vendors/1/edit).
            {
                title: t('All vendors'),
                href: vendorsIndex(),
                isActive: isCurrentOrParentUrl(vendorsIndex()),
            },
            { title: t('Vendor rates'), href: ratesIndex() },
            { title: t('Purchase plan'), href: purchasePlanIndex() },
        ],
    };

    const payments: NavGroup = {
        title: t('Payments'),
        icon: Wallet,
        items: [
            // Yesterday's deliveries, customer by customer, to collect.
            {
                title: t('Daily collection'),
                href: collectionsIndex(),
                isActive: url.startsWith('/collections'),
            },
            { title: t('Who owes'), href: paymentsIndex() },
            { title: t('Bills'), href: paymentBills() },
            // Also lit while looking at one receipt (/payments/receipts/R…).
            {
                title: t('Received'),
                href: paymentHistory(),
                isActive:
                    isCurrentUrl(paymentHistory()) ||
                    url.startsWith('/payments/receipts/'),
            },
            ...(can.operations
                ? [{ title: t('Pay vendors'), href: vendorPaymentsIndex() }]
                : []),
            // Staff who cannot see Orders (the accountant) find it here.
            ...(can.operations ? [] : [customers]),
        ],
    };

    const expenses: NavGroup = {
        title: t('Expenses'),
        icon: Receipt,
        items: [
            // Also lit while editing an expense (/expenses/1/edit).
            {
                title: t('All expenses'),
                href: expensesIndex(),
                isActive:
                    isCurrentUrl(expensesIndex()) ||
                    /^\/expenses\/\d+\/edit/.test(url),
            },
            { title: t('Add expense'), href: expenseCreate() },
        ],
    };

    const reports: NavGroup = {
        title: t('Reports'),
        icon: BarChart3,
        items: [
            {
                title: t('Day by day summary'),
                href: reportsDaily(),
                isActive: url.startsWith('/reports/daily'),
            },
            { title: t('Overall summary'), href: reportsSummary() },
            // Lit whatever customer, dates or type are chosen.
            {
                title: t('Customer report'),
                href: reportsIndex(),
                isActive: isCurrentUrl(reportsIndex()),
            },
            { title: t('Trip report'), href: tripsIndex() },
            { title: t('Driver settlement'), href: driverSettlement() },
            { title: t('Account settlement'), href: accountSettlement() },
        ],
    };

    const configuration: NavGroup = {
        title: t('Configuration'),
        icon: SlidersHorizontal,
        items: [
            ...(can.admin
                ? [{ title: t('Users & roles'), href: usersIndex() }]
                : []),
            { title: t('Drivers'), href: driversIndex() },
            { title: t('Vehicles'), href: vehiclesIndex() },
            { title: t('WhatsApp'), href: whatsappIndex() },
            ...(can.admin
                ? [
                      { title: t('Webhooks'), href: webhooksIndex() },
                      { title: t('Activity log'), href: activityIndex() },
                  ]
                : []),
        ],
    };

    const groups: NavGroup[] = [
        ...(can.operations ? [vendors, orders] : []),
        ...(can.payments ? [payments, expenses] : []),
        ...(can.reports ? [reports] : []),
        ...(can.operations ? [warehouse, configuration] : []),
    ];

    return (
        <Sidebar
            collapsible="icon"
            variant="sidebar"
            side={isRtl ? 'right' : 'left'}
            className="border-none!"
        >
            <SidebarHeader className="h-18 justify-center border-b border-white/[0.1] px-3 py-0 group-data-[collapsible=icon]:px-1">
                <Link
                    href={home}
                    prefetch
                    className="flex shrink-0 items-center overflow-hidden rounded-xl p-1.5 transition-colors duration-200 outline-none group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:p-0.5 hover:bg-white/[0.04] focus-visible:ring-2 focus-visible:ring-sidebar-ring"
                >
                    <AppLogo tone="white" className="text-[1.2rem]" />
                </Link>
            </SidebarHeader>

            <SidebarContent className="gap-5 pt-5 pb-6">
                {can.office && (
                    <NavMain
                        label={t('Overview')}
                        items={[
                            {
                                title: t('Dashboard'),
                                href: dashboard(),
                                icon: LayoutGrid,
                            },
                            ...(can.operations
                                ? [
                                      {
                                          title: t('Website messages'),
                                          href: contactRequestsIndex(),
                                          icon: MessageSquareText,
                                          badge: props.unansweredMessages,
                                      },
                                  ]
                                : []),
                        ]}
                    />
                )}
                {groups.length > 0 && (
                    <NavGroups label={t('Manage')} groups={groups} />
                )}
                {(can.driver || !can.office) && (
                    <NavMain
                        label={t('Driver')}
                        items={[
                            {
                                title: t('My tasks'),
                                href: driverIndex(),
                                icon: Smartphone,
                            },
                        ]}
                    />
                )}
            </SidebarContent>

            <NavFooter />
        </Sidebar>
    );
}
