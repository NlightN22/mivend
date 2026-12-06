import { findingTitle, type OrderCheckFinding, type OrgBreakdown } from './orderCheckMessages';
import type { OrderReservation } from '../api/reservation';

export interface OrgRow {
    id: string;
    name: string;
    stock: number;
    hasContract: boolean;
    selling: boolean;
}

export interface LineCheckView {
    needed: number;
    available: number | null;
    stockTitle: string | null;
    contractOk: boolean;
    // Live order.warehouse-stock condition; null until availability is loaded.
    warehouseShort: boolean | null;
    allowed: number;
    contractTitle: string | null;
    orgRows: OrgRow[];
}

export const CONTRACT_CODE = 'erp.contract-with-storage-organization';
export const STOCK_CODE = 'erp.organization-stock';
export const WAREHOUSE_STOCK_CODE = 'order.warehouse-stock';
export const CONTRACT_UNRESOLVED_CODE = 'order.contract-unresolved';
// Line findings of these checks are drawn in the Available and Price cells; every other finding is listed as text.
export const BELOW_FLOOR_CODE = 'order.below-floor-price';
const COLUMN_CODES = new Set([CONTRACT_CODE, STOCK_CODE, WAREHOUSE_STOCK_CODE, BELOW_FLOOR_CODE]);

export function isBelowFloor(findings: OrderCheckFinding[]): boolean {
    return findings.some(f => f.checkCode === BELOW_FLOOR_CODE);
}

export function contractBlockedSkus(
    findings: OrderCheckFinding[],
    lines: { id: string; productVariant: { sku: string } }[],
): string[] {
    const refs = new Set(findings.filter(f => f.checkCode === CONTRACT_CODE).map(f => f.lineRef));
    return lines.filter(l => refs.has(l.id)).map(l => l.productVariant.sku);
}

export function listedFindings(findings: OrderCheckFinding[]): OrderCheckFinding[] {
    return findings.filter(f => !(COLUMN_CODES.has(f.checkCode) && f.lineRef));
}

export function orgRows(
    storage: OrgBreakdown[] | undefined,
    sellingId: string | undefined,
): OrgRow[] {
    return (storage ?? []).map(o => ({
        id: o.id,
        name: o.name ?? o.id,
        stock: o.stock,
        hasContract: o.hasContract,
        selling: o.id === sellingId,
    }));
}

export function lineCheckView(
    quantity: number,
    warehouseAvailable: number | undefined,
    findings: OrderCheckFinding[],
    warehouseShort: boolean | null = null,
): LineCheckView {
    const contract = findings.find(f => f.checkCode === CONTRACT_CODE);
    const stock = findings.find(f => f.checkCode === STOCK_CODE);
    const source = stock ?? contract;
    const needed = stock?.facts.needed ?? quantity;
    const contractOk = !contract;
    const organization = source?.facts.organization;
    return {
        needed,
        available: stock ? (stock.facts.available ?? 0) : (warehouseAvailable ?? null),
        stockTitle: stock ? findingTitle(stock.messageKey) : null,
        contractOk,
        warehouseShort,
        allowed: contractOk ? needed : 0,
        contractTitle: contract ? findingTitle(contract.messageKey) : null,
        orgRows: orgRows(source?.facts.storageOrganizations, organization?.id),
    };
}

export function lineReservedQuantity(reservations: OrderReservation[], lineId: string): number {
    return reservations
        .filter(r => r.status === 'active' && r.orderLineId === lineId)
        .reduce((total, r) => total + r.quantity, 0);
}

export function checksSummary(findings: OrderCheckFinding[]): {
    lineCount: number;
    belowFloorLineCount: number;
    hasContractIssue: boolean;
    listed: OrderCheckFinding[];
} {
    const linesOf = (match: (code: string) => boolean): Set<string | null> =>
        new Set(findings.filter(f => match(f.checkCode) && f.lineRef).map(f => f.lineRef));
    return {
        lineCount: linesOf(code => code !== BELOW_FLOOR_CODE && COLUMN_CODES.has(code)).size,
        belowFloorLineCount: linesOf(code => code === BELOW_FLOOR_CODE).size,
        hasContractIssue: findings.some(
            f => f.checkCode === CONTRACT_CODE || f.checkCode === CONTRACT_UNRESOLVED_CODE,
        ),
        listed: listedFindings(findings),
    };
}
