import { tr } from '../utils/lazyLabels';
import { partnerConditionsToUrl, toggleUnassignedCondition } from './partnersList';
import type { DashboardData, DashboardSection } from './dashboard';

export interface KpiCardConfig {
    key: string;
    section: DashboardSection;
    label: string;
    to: string;
    accent?: boolean;
    value: (data: DashboardData) => number;
    available?: (data: DashboardData) => boolean;
    caption?: (data: DashboardData) => string;
}

const PENDING_APPROVALS_CARD: KpiCardConfig = {
    key: 'pending-approvals',
    section: 'approvals',
    get label() {
        return tr('dashboardParts.kpi.pendingApprovals');
    },
    to: '/approvals',
    accent: true,
    value: data => data.pendingApprovalsCount,
    available: data => data.workApprovalsAvailable,
};

// visibleOrders/counterparties are already scoped by the backend access scope (own/department/all).
// so these counts need no extra query to be department-wide for non-manager roles.
const MANAGER_CARDS: KpiCardConfig[] = [
    {
        key: 'active-orders',
        section: 'orders',
        get label() {
            return tr('dashboardParts.kpi.activeOrders');
        },
        to: '/orders',
        value: data => data.activeOrdersCount,
        caption: data =>
            tr('dashboardParts.kpi.placedLast24h', { count: data.activeOrdersPlacedLast24h }),
    },
    {
        key: 'awaiting-shipment',
        section: 'orders',
        get label() {
            return tr('dashboardParts.kpi.awaitingShipment');
        },
        to: '/orders',
        accent: true,
        value: data => data.awaitingShipmentCount,
        caption: data => tr('dashboardParts.kpi.overdue', { count: data.overdueCount }),
    },
    PENDING_APPROVALS_CARD,
    {
        key: 'my-clients',
        section: 'clients',
        get label() {
            return tr('dashboardParts.kpi.myClients');
        },
        to: '/customers',
        value: data => data.myClientsCount,
    },
];

// Operator holds no approval permissions (see seed-access-roles.mjs), so no approvals cards are shown.
// Its counterparty scope is 'department', so the shared visibleOrders/counterparties queries apply.
const OPERATOR_CARDS: KpiCardConfig[] = [
    {
        key: 'department-orders',
        section: 'orders',
        get label() {
            return tr('dashboardParts.kpi.departmentOrders');
        },
        to: '/orders',
        value: data => data.activeOrdersCount,
        caption: data =>
            tr('dashboardParts.kpi.placedLast24h', { count: data.activeOrdersPlacedLast24h }),
    },
    {
        key: 'awaiting-shipment',
        section: 'orders',
        get label() {
            return tr('dashboardParts.kpi.awaitingShipment');
        },
        to: '/orders',
        accent: true,
        value: data => data.awaitingShipmentCount,
        caption: data => tr('dashboardParts.kpi.overdue', { count: data.overdueCount }),
    },
    {
        key: 'department-clients',
        section: 'clients',
        get label() {
            return tr('dashboardParts.kpi.departmentClients');
        },
        to: '/customers',
        value: data => data.myClientsCount,
    },
];

const APPROVER_CARDS: KpiCardConfig[] = [
    PENDING_APPROVALS_CARD,
    {
        key: 'department-orders',
        section: 'orders',
        get label() {
            return tr('dashboardParts.kpi.departmentOrders');
        },
        to: '/orders',
        value: data => data.activeOrdersCount,
        caption: data =>
            tr('dashboardParts.kpi.placedLast24h', { count: data.activeOrdersPlacedLast24h }),
    },
    {
        key: 'awaiting-shipment',
        section: 'orders',
        get label() {
            return tr('dashboardParts.kpi.awaitingShipment');
        },
        to: '/orders',
        accent: true,
        value: data => data.awaitingShipmentCount,
        caption: data => tr('dashboardParts.kpi.overdue', { count: data.overdueCount }),
    },
    {
        key: 'department-clients',
        section: 'clients',
        get label() {
            return tr('dashboardParts.kpi.departmentClients');
        },
        to: '/customers',
        value: data => data.myClientsCount,
    },
    {
        key: 'unassigned-clients',
        section: 'clients',
        get label() {
            return tr('dashboardParts.kpi.unassignedClients');
        },
        to: '/customers?managerId=__unassigned__',
        accent: true,
        value: data => data.unassignedClientsCount,
    },
];

// UI-only keys (not domain data), mirroring existing roleCode checks; role codes stay DB-driven.
const APPROVER_ROLE_CODES = new Set(['department-head', 'general-director', 'security-officer']);

const unassignedPartnersPath = (): string =>
    `/partners?pfilters=${encodeURIComponent(partnerConditionsToUrl(toggleUnassignedCondition([])))}`;

const PARTNER_CARDS: Record<string, { key: string; label: string; to: () => string }> = {
    'my-clients': { key: 'my-partners', label: 'myPartners', to: () => '/partners' },
    'department-clients': {
        key: 'department-partners',
        label: 'departmentPartners',
        to: () => '/partners',
    },
    'unassigned-clients': {
        key: 'unassigned-partners',
        label: 'unassignedPartners',
        to: unassignedPartnersPath,
    },
};

function toPartnerCard(card: KpiCardConfig): KpiCardConfig {
    const partner = PARTNER_CARDS[card.key];
    if (!partner) return card;
    return {
        ...card,
        key: partner.key,
        to: partner.to(),
        get label() {
            return tr(`dashboardParts.kpi.${partner.label}`);
        },
    };
}

function cardsOfRole(roleCode: string | null): KpiCardConfig[] {
    if (roleCode === null || roleCode === 'manager') return MANAGER_CARDS;
    if (roleCode === 'operator') return OPERATOR_CARDS;
    if (APPROVER_ROLE_CODES.has(roleCode)) return APPROVER_CARDS;
    return MANAGER_CARDS;
}

// With the partner right the client cards count and open partners, never the counterparty list.
export function getDashboardKpiCards(
    roleCode: string | null,
    partners = false,
    registry = false,
): KpiCardConfig[] {
    const cards = cardsOfRole(roleCode);
    if (partners) return cards.map(toPartnerCard);
    return registry ? cards : cards.filter(card => card.section !== 'clients');
}
