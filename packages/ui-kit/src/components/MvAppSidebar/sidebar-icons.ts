import type { Component } from 'vue';
import {
    IconApps,
    IconBox,
    IconCash,
    IconChartBar,
    IconChecklist,
    IconFileDiff,
    IconFileInvoice,
    IconFiles,
    IconHistory,
    IconHome,
    IconMessageReport,
    IconReceiptRefund,
    IconSignature,
    IconSettings,
    IconStack2,
    IconTarget,
    IconTags,
    IconUsers,
    IconUsersGroup,
} from '@tabler/icons-vue';

const ICONS: Record<string, Component> = {
    dashboard: IconHome,
    customers: IconUsers,
    documents: IconFiles,
    orders: IconBox,
    proformaInvoices: IconFileInvoice,
    discounts: IconTags,
    customerClaim: IconMessageReport,
    salesCorrection: IconReceiptRefund,
    orderCorrection: IconFileDiff,
    powerOfAttorney: IconSignature,
    settlements: IconCash,
    salesPlans: IconTarget,
    approvals: IconChecklist,
    team: IconUsersGroup,
    bulkOperations: IconStack2,
    analytics: IconChartBar,
    changeJournal: IconHistory,
    settings: IconSettings,
};

export function sidebarIcon(key: string | undefined): Component {
    return (key && ICONS[key]) || IconApps;
}
