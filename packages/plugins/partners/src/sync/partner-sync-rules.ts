import { hasValidTaxId } from '../partner-population';
import { canSeePartner } from '../partner-rules';
import type { PartnerScope } from '../types';

export const SYNC_REVIEW = 'sync-conflict';
export const SYNC_TOO_LARGE = 'sync-too-large';
export const SYNC_NO_MANAGER = 'sync-no-manager';
export const COMPONENT_CAP = 1000;

export type NotEligibleReason =
    | 'not-found'
    | 'sync-not-configured'
    | 'outside-group'
    | 'no-valid-tax-id'
    | 'inactive'
    | 'no-manager';

export type EnsureResult =
    | { status: 'existing'; partnerId: number }
    | { status: 'created'; partnerId: number; linkedCounterpartyIds: number[] }
    | { status: 'joined'; partnerId: number }
    | { status: 'not-eligible'; reason: NotEligibleReason }
    | { status: 'review'; partnerIds: number[]; newlyFlagged: boolean }
    | { status: 'too-large' };

export function eligibility(input: {
    exists: boolean;
    groupConfigured: boolean;
    inGroup: boolean;
    isActive: boolean;
    taxId: string | null;
}): NotEligibleReason | null {
    if (!input.exists) return 'not-found';
    if (!input.groupConfigured) return 'sync-not-configured';
    if (!input.inGroup) return 'outside-group';
    if (!input.isActive) return 'inactive';
    return hasValidTaxId(input.taxId) ? null : 'no-valid-tax-id';
}

// A component is counted among partners the counterparties already belong to: none creates, one joins, several need staff.
export function decideAction(partnerIds: readonly number[]): 'create' | 'join' | 'review' {
    const distinct = new Set(partnerIds).size;
    return distinct === 0 ? 'create' : distinct === 1 ? 'join' : 'review';
}

export function responsibleInScope(managerId: string | null, scope: PartnerScope): string | null {
    return managerId !== null && canSeePartner(scope, managerId) ? managerId : null;
}
