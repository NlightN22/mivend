import { renewalRefusalCode } from 'shared/src/contract-renewal-refusals';

export const CONTRACT_STATUSES = [
    'upcoming',
    'active',
    'expiring',
    'expired',
    'terminated',
    'unknown-term',
] as const;
export type ContractStatusCode = (typeof CONTRACT_STATUSES)[number];

export const CONTRACT_STATUS_VARIANT: Record<
    ContractStatusCode,
    'neutral' | 'success' | 'warning' | 'danger' | 'info'
> = {
    upcoming: 'info',
    active: 'success',
    expiring: 'warning',
    expired: 'danger',
    terminated: 'neutral',
    'unknown-term': 'neutral',
};

export function statusVariant(
    status: string,
): 'neutral' | 'success' | 'warning' | 'danger' | 'info' {
    return CONTRACT_STATUS_VARIANT[status as ContractStatusCode] ?? 'neutral';
}

// A fixed two-value ERP enum, the same list the server validates.
export const SETTLEMENT_MODES = ['by-orders', 'by-contract'] as const;

// Fields the portal edits, in the order of the form; every other contract field is owned by the ERP or local.
export const PORTAL_FIELDS = [
    'name',
    'priceTypeId',
    'contractKind',
    'paymentKind',
    'paymentDelayDays',
    'brandManufacturerId',
    'validFrom',
    'validTo',
    'isActive',
    'autoRenewal',
    'renewalNoticeDays',
    'equipmentValueMinor',
    'equipmentWriteOffPercent',
] as const;
export type PortalField = (typeof PORTAL_FIELDS)[number];

// Fixed once any movement exists on the contract; the server refuses a change.
export const IMMUTABLE_AFTER_CREATE = ['organizationId', 'currency', 'counterpartyId'] as const;

export const ERP_OWNED_FIELDS = [
    'creditLimit',
    'effectiveCreditLimit',
    'debtDaysLimit',
    'controlledIndividually',
    'isCustomerContract',
] as const;

export type ContractValues = Record<PortalField, string | number | boolean | null>;

export function changedFields(before: ContractValues, after: ContractValues): PortalField[] {
    return PORTAL_FIELDS.filter(f => (before[f] ?? null) !== (after[f] ?? null));
}

export const RENEWAL_REFUSALS = [
    'terminated',
    'no_term',
    'not_after_current',
    'over_maximum',
    'not_found',
    'already_renewed',
] as const;
export type RenewalRefusal = (typeof RENEWAL_REFUSALS)[number];

// The server sends the stable code only inside the bulk result; a single renewal carries the shared message text.
export function refusalCode(message: string): RenewalRefusal | null {
    return renewalRefusalCode(message);
}

export interface RenewalSource {
    isActive: boolean;
    validTo: string | null;
}

export function addMonths(date: string, months: number): string {
    const d = new Date(`${date}T00:00:00Z`);
    const day = d.getUTCDate();
    d.setUTCDate(1);
    d.setUTCMonth(d.getUTCMonth() + months);
    const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
    d.setUTCDate(Math.min(day, last));
    return d.toISOString().slice(0, 10);
}

export function addDays(date: string, days: number): string {
    const d = new Date(`${date}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + days);
    return d.toISOString().slice(0, 10);
}

// The new end for `months` whole months after the current end: the term starts the day after it.
export function endAfterMonths(validTo: string, months: number): string {
    return addDays(addMonths(addDays(validTo, 1), months), -1);
}

export function renewalRefusal(
    contract: RenewalSource,
    newEnd: string | null,
    maxMonths: number,
): RenewalRefusal | null {
    if (!contract.isActive) return 'terminated';
    if (!contract.validTo) return 'no_term';
    if (newEnd && newEnd <= contract.validTo) return 'not_after_current';
    if (newEnd && newEnd > addMonths(addDays(contract.validTo, 1), maxMonths))
        return 'over_maximum';
    return null;
}

export function canRenew(contract: RenewalSource): boolean {
    return contract.isActive && contract.validTo !== null;
}

export const COMMITMENT_STATES = ['OK', 'AWAITING_ERP', 'NO_TERM', 'INACTIVE', 'NOT_READ'] as const;

export type TermProblem = 'termRequired' | 'termOrder' | 'termTooLong';

export function termProblem(
    validFrom: string,
    validTo: string,
    maxMonths: number,
): TermProblem | null {
    if (!validFrom || !validTo) return 'termRequired';
    if (validTo < validFrom) return 'termOrder';
    return validTo > addMonths(validFrom, maxMonths) ? 'termTooLong' : null;
}

export function daysBetween(from: string, to: string): number {
    const ms = Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`);
    return Math.round(ms / 86_400_000);
}

export function distinctValues(contracts: { [key: string]: unknown }[], field: string): string[] {
    const values = contracts
        .map(c => c[field])
        .filter((v): v is string => typeof v === 'string' && v !== '');
    return [...new Set(values)].sort((a, b) => a.localeCompare(b));
}

// A positive decimal with at most `fraction` digits after the point.
export function validTarget(value: string, fraction: number): boolean {
    const re = new RegExp(`^\\d+(\\.\\d{1,${fraction}})?$`);
    return re.test(value.trim()) && Number(value) > 0;
}

// The notice period exists exactly when the contract renews automatically; the server enforces the same rule.
export function renewalProblem(autoRenewal: boolean, noticeDays: string): 'noticeRequired' | null {
    if (!autoRenewal) return null;
    return /^\d+$/.test(noticeDays) && Number(noticeDays) >= 1 ? null : 'noticeRequired';
}
