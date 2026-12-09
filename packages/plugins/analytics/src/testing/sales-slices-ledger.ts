import { existsSync, readFileSync } from 'node:fs';

export interface LedgerSaleLine {
    customerId: string;
    productId: string;
    at: string;
    amount: string;
    quantity: string;
}

interface WireTime {
    seconds?: string | number;
    nanos?: number;
}

interface WireCondition {
    productIds?: string[];
    [other: string]: unknown;
}

export interface LedgerSlice {
    sliceId: string;
    customerIds?: string[];
    condition?: WireCondition | null;
    negateCondition?: boolean;
    includeConditions?: WireCondition[];
    excludeConditions?: WireCondition[];
    validFrom?: WireTime | null;
    validTo?: WireTime | null;
    [other: string]: unknown;
}

const millis = (time?: WireTime | null): number | null =>
    time ? Number(time.seconds ?? 0) * 1000 + Math.floor((time.nanos ?? 0) / 1e6) : null;

const listed = (value: unknown): boolean => Array.isArray(value) && value.length > 0;

// Only customer ids and product ids are understood; any other selector fails loudly instead of counting wrong.
function assertSupported(slice: LedgerSlice): void {
    const conditions = [
        slice.condition,
        ...(slice.includeConditions ?? []),
        ...(slice.excludeConditions ?? []),
    ];
    const unsupported = conditions.some(c =>
        Object.entries(c ?? {}).some(([key, v]) => key !== 'productIds' && listed(v)),
    );
    const selectors = ['customerGroupIds', 'counterpartyManagerIds', 'counterpartyAnyManagerIds'];
    if (unsupported || selectors.some(key => listed(slice[key])))
        throw new Error(`slice ${slice.sliceId} uses a selector the sales ledger does not know`);
}

const matches = (condition: WireCondition | null | undefined, productId: string): boolean =>
    !listed(condition?.productIds) || condition?.productIds?.includes(productId) === true;

export interface LedgerRow {
    sliceId: string;
    currency: string;
    productQuantity: string;
    productAmount: string;
    linesWithoutAmount: string;
}

// Real amounts of the seeded sale lines per slice (basis SALES, granularity NONE); a slice with no line has no row.
export function ledgerRows(
    lines: readonly LedgerSaleLine[],
    from: WireTime | null | undefined,
    to: WireTime | null | undefined,
    slices: readonly LedgerSlice[],
): LedgerRow[] {
    const rows: LedgerRow[] = [];
    for (const slice of slices) {
        assertSupported(slice);
        const start = Math.max(millis(from) ?? -Infinity, millis(slice.validFrom) ?? -Infinity);
        const end = Math.min(millis(to) ?? Infinity, millis(slice.validTo) ?? Infinity);
        const taken = lines.filter(line => {
            const at = Date.parse(line.at);
            if (at < start || at >= end) return false;
            if (!listed(slice.customerIds) || !slice.customerIds?.includes(line.customerId))
                return false;
            const inCondition = matches(slice.condition, line.productId);
            if (inCondition === Boolean(slice.negateCondition)) return false;
            const include = slice.includeConditions ?? [];
            if (include.length && !include.some(c => matches(c, line.productId))) return false;
            return !(slice.excludeConditions ?? []).some(c => matches(c, line.productId));
        });
        if (taken.length === 0) continue;
        const sum = (key: 'amount' | 'quantity', digits: number): string =>
            taken.reduce((total, line) => total + Number(line[key]), 0).toFixed(digits);
        rows.push({
            sliceId: slice.sliceId,
            currency: 'RUB',
            productQuantity: sum('quantity', 3),
            productAmount: sum('amount', 2),
            linesWithoutAmount: '0',
        });
    }
    return rows;
}

interface SlicesRequest {
    basis: string;
    contractIds?: string[];
    split?: string;
    from?: WireTime | null;
    to?: WireTime | null;
    slices: LedgerSlice[];
}

function readLines(file: string | undefined): LedgerSaleLine[] {
    if (!file || !existsSync(file)) return [];
    return JSON.parse(readFileSync(file, 'utf8')) as LedgerSaleLine[];
}

// Basis SALES with seeded lines in the ledger file counts them; every other call echoes the asked slice in `currency`.
export function sliceRows(request: SlicesRequest, ledgerFile: string | undefined): object[] {
    const lines = readLines(ledgerFile);
    if (request.basis === 'ORDER_SLICE_BASIS_SALES' && lines.length > 0)
        return ledgerRows(lines, request.from, request.to, request.slices);
    return request.slices.map(slice => ({
        sliceId: slice.sliceId,
        currency: JSON.stringify({
            ...slice,
            basis: request.basis,
            contractIds: request.contractIds,
            split: request.split,
        }),
        productQuantity: '0.000',
        productAmount: '0.00',
        linesWithoutAmount: '0',
    }));
}
