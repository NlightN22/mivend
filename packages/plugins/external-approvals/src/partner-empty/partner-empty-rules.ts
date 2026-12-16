import type { EmptyDecision } from '@mivend/plugin-partners';

export interface OpenBalance {
    currency: string;
    amount: number;
}

export interface HangFacts {
    agreementNumbers: string[];
    commitmentNumbers: string[];
    programParticipations: string[];
    openBalances: OpenBalance[];
    openSettlements: number;
    openOrders: number;
    unpaidProformas: number;
    portalUsers: number;
    territoryAssignments: number;
}

export interface PartnerState {
    status: string;
    retired: boolean;
    openLinks: number;
    managerErpId: string | null;
}

export type EmptyPlan =
    | { decision: Exclude<EmptyDecision, 'task'>; detail: string | null }
    | { decision: 'task'; detail: string };

export function hangingParts(facts: HangFacts): string[] {
    const parts: Array<[string, number]> = [
        ['agreements', facts.agreementNumbers.length],
        ['commitments', facts.commitmentNumbers.length],
        ['programs', facts.programParticipations.length],
        ['balances', facts.openBalances.length],
        ['settlements', facts.openSettlements],
        ['orders', facts.openOrders],
        ['proforma-invoices', facts.unpaidProformas],
        ['portal-users', facts.portalUsers],
        ['territories', facts.territoryAssignments],
    ];
    return parts.filter(([, count]) => count > 0).map(([name]) => name);
}

// Pure decision: facts is read only for a partner that is active and has no open link.
export function planEmptyPartner(
    state: PartnerState,
    facts: HangFacts | null,
    allowTask: boolean,
): EmptyPlan {
    if (state.retired || state.status !== 'active')
        return { decision: 'skipped', detail: 'inactive' };
    if (state.openLinks > 0) return { decision: 'has-link', detail: null };
    if (!facts) return { decision: 'skipped', detail: 'no-facts' };
    const parts = hangingParts(facts);
    if (parts.length === 0) return { decision: 'deactivated', detail: null };
    if (!allowTask) return { decision: 'skipped', detail: `still-attached: ${parts.join(', ')}` };
    if (!state.managerErpId) return { decision: 'skipped', detail: 'no-responsible-manager' };
    return { decision: 'task', detail: parts.join(', ') };
}
