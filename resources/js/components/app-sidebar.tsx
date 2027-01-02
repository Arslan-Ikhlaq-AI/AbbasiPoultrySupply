import { Link, usePage } from '@inertiajs/react';
import {
    Banknote,
    BarChart3,
    CalendarCheck,
    ChartPie,
    ClipboardList,
    HandCoins,
    Landmark,
    LayoutGrid,
    MessageSquareText,
    NotebookText,
    ReceiptText,
    ShoppingCart,
    SlidersHorizontal,
    Smartphone,
    Store,
    Tags,
    Truck,
    Wallet,
    Warehouse,
} from 'lucide-react';
import AppLogo from '@/components/app-logo';
import { NavFooter } from '@/components/nav-footer';
import { NavGroups, NavMain } from '@/components/nav-main';
import type { NavGroup } from '@/components/nav-main';
import type { NavItem } from '@/types';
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
import { index as backupIndex } from '@/routes/backup';
import { index as bulkPurchasesIndex } from '@/routes/bulk-purchases';
import { index as collectionsIndex } from '@/routes/collections';
import { index as contactRequestsIndex } from '@/routes/contact-requests';
import { index as customersIndex } from '@/routes/customers';
import { index as deliveryRouteIndex } from '@/routes/delivery-route';
import { index as driverIndex } from '@/routes/driver';
import { index as expensesIndex } from '@/routes/expenses';
import { index as driversIndex } from '@/routes/drivers';
import { index as moneyIndex } from '@/routes/money';
import { index as ordersIndex } from '@/routes/orders';
import {
    bills as paymentBills,
    history as paymentHistory,
    index as paymentsIndex,
} from '@/routes/payments';
import { index as purchasePlanIndex } from '@/routes/purchase-plan';
import { index as ratesIndex } from '@/routes/rates';
import {
    day as reportsDay,
    fullDay as reportsFullDay,
    index as reportsIndex,
    payments as reportsPayments,
    summary as reportsSummary,
    vendors as reportsVendors,
} from '@/routes/reports';
import {
    accounts as accountSettlement,
    close as closeDay,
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
| The menu is the working day, top to bottom, as single links:
| today -> rates -> orders -> purchase plan -> trips -> collect money ->
| pay vendors -> expenses -> stock -> close the day -> overall summary.
| Everything that is not daily work sits under "More": people, money,
| reports and setup. Each person only sees the
| parts their role may open. Personal settings (profile, password,
| appearance) are in the account menu at the bottom.
*/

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

    // The working day, in the order it is done.
    const day: NavItem[] = [
        ...(can.office
            ? [{ title: t('Today'), href: dashboard(), icon: LayoutGrid }]
            : []),
        ...(can.operations
            ? [
                  { title: t('Vendor rates'), href: ratesIndex(), icon: Tags },
                  // Also lit on the quick sheet and while making or editing an order.
                  {
                      title: t('Orders'),
                      href: ordersIndex(),
                      icon: ClipboardList,
                      isActive: url.startsWith('/orders'),
                  },
                  {
                      title: t('Purchase plan'),
                      href: purchasePlanIndex(),
                      icon: ShoppingCart,
                  },
                  {
                      title: t('Trips'),
                      href: assignmentsIndex(),
                      icon: Truck,
                      isActive: url.startsWith('/assignments'),
                  },
              ]
            : []),
        ...(can.payments
            ? [
                  {
                      title: t('Collect money'),
                      href: collectionsIndex(),
                      icon: HandCoins,
                      isActive: url.startsWith('/collections'),
                  },
              ]
            : []),
        // The money going out: what we pay the vendors, and the expenses.
        ...(can.payments && can.operations
            ? [
                  {
                      title: t('Pay vendors'),
                      href: vendorPaymentsIndex(),
                      icon: Banknote,
                      isActive: url.startsWith('/payments/vendors'),
                  },
              ]
            : []),
        ...(can.payments
            ? [
                  // Also lit while adding or editing an expense.
                  {
                      title: t('Expenses'),
                      href: expensesIndex(),
                      icon: ReceiptText,
                      isActive: url.startsWith('/expenses'),
                  },
                  // Cash, Easypaisa, JazzCash and bank: every payment, and moving money to the bank.
                  {
                      title: t('Cash & bank'),
                      href: moneyIndex(),
                      icon: Landmark,
                      isActive: url.startsWith('/money'),
                  },
              ]
            : []),
        ...(can.operations
            ? [
                  {
                      title: t('Stock'),
                      href: warehouseIndex(),
                      icon: Warehouse,
                      isActive: isCurrentUrl(warehouseIndex()),
                  },
              ]
            : []),
        ...(can.reports
            ? [
                  {
                      title: t('Payments report'),
                      href: reportsPayments(),
                      icon: NotebookText,
                      isActive: url.startsWith('/reports/payments'),
                  },
                  {
                      title: t('Close the day'),
                      href: closeDay(),
                      icon: CalendarCheck,
                      isActive: url.startsWith('/settlements/close'),
                  },
                  {
                      title: t('Overall summary'),
                      href: reportsSummary(),
                      icon: ChartPie,
                      isActive: url.startsWith('/reports/summary'),
                  },
              ]
            : []),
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
    ];

    const people: NavGroup = {
        title: t('Customers & vendors'),
        icon: Store,
        items: [
            customers,
            // Which customer is visited first, second, third...
            { title: t('Delivery route'), href: deliveryRouteIndex() },
            // Also lit while adding or editing a vendor (/vendors/create, /vendors/1/edit).
            {
                title: t('All vendors'),
                href: vendorsIndex(),
                isActive: isCurrentOrParentUrl(vendorsIndex()),
            },
            { title: t('Bulk purchase'), href: bulkPurchasesIndex() },
        ],
    };

    const money: NavGroup = {
        title: t('Payments'),
        icon: Wallet,
        items: [
            { title: t('Receivables'), href: paymentsIndex() },
            { title: t('Bills'), href: paymentBills() },
            // Also lit while looking at one receipt (/payments/receipts/R…).
            {
                title: t('Received'),
                href: paymentHistory(),
                isActive:
                    isCurrentUrl(paymentHistory()) ||
                    url.startsWith('/payments/receipts/'),
            },
            // Staff who cannot see Orders (the accountant) find it here.
            ...(can.operations ? [] : [customers]),
        ],
    };

    const reports: NavGroup = {
        title: t('Reports'),
        icon: BarChart3,
        items: [
            {
                title: t('Day by day summary'),
                href: reportsDay(),
                // Also lit on the full details of a day (/reports/daily).
                isActive: url.startsWith('/reports/day'),
            },
            // The two daily reports in one: the summary on top, the payments below.
            {
                title: t('Payments and summary'),
                href: reportsFullDay(),
                isActive: url.startsWith('/reports/full-day'),
            },
            // Lit whatever customer, dates or type are chosen.
            {
                title: t('Customer report'),
                href: reportsIndex(),
                isActive: isCurrentUrl(reportsIndex()),
            },
            {
                title: t('Vendor report'),
                href: reportsVendors(),
                isActive: url.startsWith('/reports/vendors'),
            },
            { title: t('Trip report'), href: tripsIndex() },
            ...(can.operations
                ? [
                      // Every trip of every day: running or ended.
                      { title: t('All trips'), href: allTripsIndex() },
                      {
                          title: t('Daily stock report'),
                          href: warehouseDaily(),
                      },
                      {
                          title: t('Overall stock report'),
                          href: warehouseReport(),
                      },
                  ]
                : []),
            { title: t('Driver settlement'), href: driverSettlement() },
            { title: t('Account settlement'), href: accountSettlement() },
        ],
    };

    const configuration: NavGroup = {
        title: t('Setup'),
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
                      // The work of each day in its own folder, and importing such folders.
                      { title: t('Backup & import'), href: backupIndex() },
                  ]
                : []),
        ],
    };

    const groups: NavGroup[] = [
        ...(can.operations ? [people] : []),
        ...(can.payments ? [money] : []),
        ...(can.reports ? [reports] : []),
        ...(can.operations ? [configuration] : []),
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
                {day.length > 0 && <NavMain label={t('The day')} items={day} />}
                {groups.length > 0 && (
                    <NavGroups label={t('More')} groups={groups} />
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
