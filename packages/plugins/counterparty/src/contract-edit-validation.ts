import { UserInputError } from '@vendure/core';
import type { ContractEquipmentInput } from './contract-equipment-fields';
import type { ContractLegalInput } from './contract-legal-fields';

// A fixed two-value ERP enum, not business data.
export const SETTLEMENT_MODES = ['by-orders', 'by-contract'] as const;
export type SettlementMode = (typeof SETTLEMENT_MODES)[number];

// ERP wire value of the brand-dedicated contract type, which must name a manufacturer.
export const MANUFACTURER_REQUIRED_CONTRACT_TYPES: ReadonlySet<string> = new Set([
    'ВыделенныйДоговорПоБренду',
]);

export interface ContractCreateInput {
    counterpartyId: string;
    name: string;
    organizationId: string;
    contractDate: string;
    validFrom: string;
    validTo: string;
    priceTypeId?: string | null;
    paymentKind: string;
    contractType: string;
    contractKind: string;
    settlementMode: string;
    currency: string;
    paymentDelayDays?: number | null;
    brandManufacturerId?: string | null;
    isActive?: boolean | null;
}

export interface ContractUpdateInput extends ContractLegalInput, ContractEquipmentInput {
    id: string;
    expectedVersion?: number | null;
    counterpartyId?: string | null;
    name?: string | null;
    organizationId?: string | null;
    contractDate?: string | null;
    validFrom?: string | null;
    validTo?: string | null;
    priceTypeId?: string | null;
    paymentKind?: string | null;
    contractKind?: string | null;
    settlementMode?: string | null;
    currency?: string | null;
    paymentDelayDays?: number | null;
    brandManufacturerId?: string | null;
    isActive?: boolean | null;
    autoRenewal?: boolean | null;
    renewalNoticeDays?: number | null;
    reason?: string | null;
}

const REQUIRED_ON_CREATE = [
    'counterpartyId',
    'name',
    'organizationId',
    'contractDate',
    'validFrom',
    'validTo',
    'paymentKind',
    'contractType',
    'contractKind',
    'settlementMode',
    'currency',
] as const;

function blank(value: unknown): boolean {
    return value == null || String(value).trim().length === 0;
}

export function assertValidDate(value: string): void {
    const parsed = new Date(`${value}T00:00:00Z`);
    const valid =
        /^\d{4}-\d{2}-\d{2}$/.test(value) &&
        !Number.isNaN(parsed.getTime()) &&
        parsed.toISOString().slice(0, 10) === value;
    if (!valid) throw new UserInputError('The contract date must be a valid date (YYYY-MM-DD)');
}

export function assertValidValues(values: {
    contractDate?: string | null;
    validFrom?: string | null;
    validTo?: string | null;
    settlementMode?: string | null;
    paymentDelayDays?: number | null;
    autoRenewal?: boolean | null;
    renewalNoticeDays?: number | null;
}): void {
    for (const date of [values.contractDate, values.validFrom, values.validTo]) {
        if (date != null) assertValidDate(date);
    }
    if (
        values.settlementMode != null &&
        !(SETTLEMENT_MODES as readonly string[]).includes(values.settlementMode)
    ) {
        throw new UserInputError(`Unknown settlement mode: ${values.settlementMode}`);
    }
    if (values.autoRenewal === false && values.renewalNoticeDays != null) {
        throw new UserInputError('The notice period applies only to an automatic renewal');
    }
    const days = values.paymentDelayDays;
    if (days != null && (!Number.isInteger(days) || days < 0)) {
        throw new UserInputError('The payment delay must be a whole number of days, zero or more');
    }
}

export function assertValidForCreate(input: ContractCreateInput): void {
    const missing: string[] = REQUIRED_ON_CREATE.filter(key => blank(input[key]));
    if (
        MANUFACTURER_REQUIRED_CONTRACT_TYPES.has(input.contractType) &&
        blank(input.brandManufacturerId)
    ) {
        missing.push('brandManufacturerId');
    }
    if (missing.length > 0) {
        throw new UserInputError(`Required contract fields are missing: ${missing.join(', ')}`);
    }
    assertValidValues(input);
}

// The notice period exists exactly when the contract renews automatically; a whole number of days, one or more.
export function assertValidRenewal(autoRenewal: boolean, noticeDays: number | null): void {
    if (!autoRenewal) {
        if (noticeDays !== null) {
            throw new UserInputError('The notice period applies only to an automatic renewal');
        }
        return;
    }
    if (noticeDays === null || !Number.isInteger(noticeDays) || noticeDays < 1) {
        throw new UserInputError(
            'An automatic renewal needs a notice period of one or more whole days',
        );
    }
}

// The price is held on the partner, so the contract price type is never a portal decision: it is the default, or it stays as stored.
export function resolveCreatePriceType(
    given: string | null | undefined,
    fallback: string | null,
): string {
    if (fallback === null)
        throw new UserInputError('CONTRACT_PRICE_TYPE_UNRESOLVED: no default price type exists');
    if (!blank(given) && given !== fallback) {
        throw new UserInputError(
            'CONTRACT_PRICE_TYPE_NOT_EDITABLE: the price type is held on the partner',
        );
    }
    return fallback;
}

export function assertPriceTypeUnchanged(
    given: string | null | undefined,
    stored: string | null,
): void {
    if (given != null && given !== stored) {
        throw new UserInputError(
            'CONTRACT_PRICE_TYPE_NOT_EDITABLE: the price type is held on the partner',
        );
    }
}
