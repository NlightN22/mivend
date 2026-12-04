import type { ReservationTermFailureCode } from '@mivend/plugin-reservation';

import { describeBody, isRejectedBodyStatus } from '../response-mapping';

export const TOTAL_ABOVE_CAP_CONSTRAINT = 'reservation.total-above-cap';

function textOf(body: unknown): string {
    if (!body || typeof body !== 'object') return '';
    const record = body as Record<string, unknown>;
    for (const key of ['detail', 'message']) {
        if (typeof record[key] === 'string') return (record[key] as string).slice(0, 500);
    }
    for (const nested of Object.values(record)) {
        const text = textOf(nested);
        if (text) return text;
    }
    return describeBody(body);
}

// The service's cap refusal; its text names the cap, so it is kept for the staff member.
export function capRefusal(status: number, body: unknown): string | null {
    if (status !== 400 || !JSON.stringify(body ?? null).includes(TOTAL_ABOVE_CAP_CONSTRAINT)) {
        return null;
    }
    return textOf(body) || TOTAL_ABOVE_CAP_CONSTRAINT;
}

export function failureCodeOf(
    capText: string | null,
    httpStatus: number | null,
): ReservationTermFailureCode {
    if (capText) return 'total-above-cap';
    return isRejectedBodyStatus(httpStatus) ? 'rejected-body' : 'delivery';
}
