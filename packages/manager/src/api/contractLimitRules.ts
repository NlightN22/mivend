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
