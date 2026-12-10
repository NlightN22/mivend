import type { ContractLimitChangeInput } from './generated/graphql';

export const LIMIT_STATUSES = [
    'submitted',
    'approved',
    'rejected',
    'returned',
    'cancelled',
    'stale',
] as const;
export type LimitStatusCode = (typeof LIMIT_STATUSES)[number];

type Variant = 'neutral' | 'success' | 'warning' | 'danger' | 'info';

const STATUS_VARIANT: Record<LimitStatusCode, Variant> = {
    submitted: 'info',
    approved: 'success',
    rejected: 'danger',
    returned: 'warning',
    cancelled: 'neutral',
    stale: 'warning',
};

export const limitStatusVariant = (status: string): Variant =>
    STATUS_VARIANT[status as LimitStatusCode] ?? 'neutral';

export const MAX_DAYS = 36_500;
export const MAX_JUSTIFICATION = 4000;
export const MIN_JUSTIFICATION = 40;
const PLACEHOLDER = /<[^<>\n]+>/;

// A template section left as "<...>" is not a justification yet.
export function justificationProblem(text: string): 'short' | 'placeholder' | null {
    const trimmed = text.trim();
    if (trimmed.length < MIN_JUSTIFICATION) return 'short';
    return PLACEHOLDER.test(trimmed) ? 'placeholder' : null;
}
// The server's own formats: whole units of the contract currency, up to two decimals.
const LIMIT_FORMAT = /^[0-9]{1,15}(\.[0-9]{1,2})?$/;
const DAYS_FORMAT = /^[0-9]{1,5}$/;

export const validLimit = (value: string): boolean => LIMIT_FORMAT.test(value.trim());
export const validDays = (value: string): boolean =>
    DAYS_FORMAT.test(value.trim()) && Number(value) <= MAX_DAYS;

export interface LimitRow {
    contractId: string;
    name: string;
    currentLimit: string | null;
    currentDays: number | null;
    limit: string;
    days: string;
}

export function rowFor(contract: {
    id: string;
    name: string | null;
    creditLimit: string | null;
    debtDaysLimit: number | null;
}): LimitRow {
    return {
        contractId: contract.id,
        name: contract.name ?? '',
        currentLimit: contract.creditLimit,
        currentDays: contract.debtDaysLimit,
        limit: contract.creditLimit === null ? '' : String(Number(contract.creditLimit)),
        days: contract.debtDaysLimit === null ? '' : String(contract.debtDaysLimit),
    };
}

const limitChanged = (r: LimitRow): boolean =>
    r.limit.trim() !== '' &&
    (r.currentLimit === null || Number(r.limit) !== Number(r.currentLimit));
const daysChanged = (r: LimitRow): boolean =>
    r.days.trim() !== '' && (r.currentDays === null || Number(r.days) !== r.currentDays);

export type RowProblem = 'limit' | 'days';

export function rowProblems(r: LimitRow): RowProblem[] {
    const out: RowProblem[] = [];
    if (r.limit.trim() !== '' && !validLimit(r.limit)) out.push('limit');
    if (r.days.trim() !== '' && !validDays(r.days)) out.push('days');
    return out;
}

export const rowChanged = (r: LimitRow): boolean => limitChanged(r) || daysChanged(r);

// Only figures that differ are sent; an untouched row is left out. Null when nothing valid changed.
export function buildLimitInput(
    counterpartyId: string,
    rows: LimitRow[],
    justification: string | null,
): ContractLimitChangeInput | null {
    if (rows.some(r => rowProblems(r).length > 0)) return null;
    const lines = rows.filter(rowChanged).map(r => ({
        contractId: r.contractId,
        requestedLimit: limitChanged(r) ? r.limit.trim() : null,
        requestedDebtDays: daysChanged(r) ? Number(r.days) : null,
    }));
    if (lines.length === 0) return null;
    return { counterpartyId, lines, justification };
}

export interface ViolationFigures {
    code: string;
    cap: number | null;
    requested: number | null;
    exceededBy: number;
    subjectName: string;
}

// The i18n key and its parameters: a partner-level breach carries no cap or name, so its text is neutral.
export function violationMessage(v: ViolationFigures): {
    key: string;
    params: Record<string, unknown>;
} {
    return {
        key: `contracts.limit.violation.${v.code}`,
        params: {
            name: v.subjectName,
            cap: v.cap,
            requested: v.requested,
            excess: v.exceededBy,
        },
    };
}
