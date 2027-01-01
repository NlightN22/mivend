import type { StructureKind } from './partnerStructure';

export const PARTNER_TABS = [
    'overview',
    'structure',
    'sites',
    'finance',
    'risk',
    'portal',
    'history',
] as const;
export type PartnerTab = (typeof PARTNER_TABS)[number];

const TAB_RIGHT: Partial<Record<PartnerTab, string>> = {
    finance: 'ReadCounterpartyCredit',
    portal: 'ManageCounterpartyPortalAccess',
    history: 'ManagePartnerStructure',
};

export function visiblePartnerTabs(has: (permission: string) => boolean): PartnerTab[] {
    return PARTNER_TABS.filter(tab => {
        const right = TAB_RIGHT[tab];
        return !right || has(right);
    });
}

export function partnerTabFromQuery(value: unknown, allowed: readonly PartnerTab[]): PartnerTab {
    const raw = Array.isArray(value) ? value[0] : value;
    return allowed.find(tab => tab === raw) ?? 'overview';
}

export type AttentionIssue = 'review' | 'noManager' | 'noSites';

export function attentionIssues(
    partner: { reviewReason: string | null; responsibleName: string | null },
    siteCount: number | null,
): AttentionIssue[] {
    const issues: AttentionIssue[] = [];
    if (partner.reviewReason) issues.push('review');
    if (!partner.responsibleName) issues.push('noManager');
    if (siteCount === 0) issues.push('noSites');
    return issues;
}

export interface StructureOperation {
    kind: StructureKind;
    disabled: boolean;
}

export function structureOperations(
    partner: { reviewReason: string | null },
    counterpartyCount: number,
): StructureOperation[] {
    const ops: StructureOperation[] = [
        { kind: 'move', disabled: counterpartyCount < 2 },
        { kind: 'split', disabled: counterpartyCount < 2 },
        { kind: 'merge', disabled: false },
    ];
    if (partner.reviewReason) ops.push({ kind: 'resolve', disabled: false });
    return ops;
}
