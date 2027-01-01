import { createHash } from 'crypto';

export interface PartLine {
    organizationId: string | null;
    rebateAmount: number;
}

export interface PartAmount {
    organizationId: string;
    amount: number;
}

// A name-based uuid (v5 layout) so the part of one settlement and organization keeps its uuid on every rebuild.
export function partUuid(settlementUuid: string, organizationId: string): string {
    const h = createHash('sha1')
        .update(`rebate-settlement-part:${settlementUuid}:${organizationId}`)
        .digest();
    h[6] = (h[6] & 0x0f) | 0x50;
    h[8] = (h[8] & 0x3f) | 0x80;
    const hex = h.subarray(0, 16).toString('hex');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

export const partNumber = (settlementNumber: string, index: number): string =>
    `${settlementNumber}-${String(index + 1).padStart(2, '0')}`;

// The amount of an organization is the sum of the rebate of its lines, so the parts add up to the settlement exactly.
// Null when a line has no organization: the ERP would get a document that does not match the settlement.
export function splitByOrganization(
    lines: PartLine[],
    organizationIds: string[],
): PartAmount[] | null {
    const sums = new Map(organizationIds.map(id => [id, 0]));
    for (const line of lines) {
        if (line.organizationId === null || !sums.has(line.organizationId)) return null;
        sums.set(line.organizationId, sums.get(line.organizationId)! + line.rebateAmount);
    }
    return [...sums.entries()]
        .sort(([a], [b]) => (a < b ? -1 : 1))
        .map(([organizationId, amount]) => ({ organizationId, amount }));
}

export type PartStatus = 'not_sent' | 'accepted' | 'rejected' | 'posted';

// Every part posted is posted; any refused part refuses the settlement; accepted once all parts at least took it.
export function rollUpStatus(statuses: PartStatus[]): PartStatus {
    if (statuses.length === 0) return 'not_sent';
    if (statuses.includes('rejected')) return 'rejected';
    if (statuses.every(s => s === 'posted')) return 'posted';
    if (statuses.every(s => s === 'posted' || s === 'accepted')) return 'accepted';
    return 'not_sent';
}

export interface ContractPick {
    erpId: string | null;
    currencyMismatch: boolean;
}

// A contract of unknown currency passes (the ERP decides); contracts that exist but all carry another currency are a mismatch.
export function pickContract(
    rows: Array<{ erpId: string; currency: string | null }>,
    currency: string,
): ContractPick {
    const norm = (c: string): string => c.trim().toUpperCase();
    const found = rows.find(r => r.currency === null || norm(r.currency) === norm(currency));
    return { erpId: found?.erpId ?? null, currencyMismatch: !found && rows.length > 0 };
}
