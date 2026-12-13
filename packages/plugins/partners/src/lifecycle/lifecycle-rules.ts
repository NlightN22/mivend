import type { PartnerLifecycleFacts, PartnerLifecycleStateName } from './lifecycle-states';

export interface LifecycleMethodParams {
    windowDays: number;
    lostAfterDays: number;
    newWithinDays: number;
    decliningPercent: number;
    recoveredHoldDays: number;
}

export interface PreviousLifecycleState {
    state: PartnerLifecycleStateName;
    since: string;
}

const DAY_MS = 86_400_000;

export const daysBetween = (fromIso: string, toIso: string): number =>
    Math.round((Date.parse(toIso) - Date.parse(fromIso)) / DAY_MS);

// "-12.50" to -1250, exact: the amount is a decimal string, never a float.
export function decimalToMinor(value: string): number {
    const match = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(value.trim());
    if (!match) throw new Error('Unreadable amount from the analytics service');
    const minor = Number(match[2]) * 100 + Number((match[3] ?? '').padEnd(2, '0'));
    return match[1] ? -minor : minor;
}

// No shipment in the history and no earlier state means the partner has no state yet (null).
export function computeLifecycleState(
    facts: PartnerLifecycleFacts,
    method: LifecycleMethodParams,
    previous: PreviousLifecycleState | null,
    today: string,
): PartnerLifecycleStateName | null {
    if (facts.daysSinceLast === null) return previous ? 'lost' : null;
    if (facts.daysSinceLast > method.lostAfterDays) return 'lost';
    if (facts.amountCurrentMinor <= 0) return 'fading';
    if (previous?.state === 'lost') return 'recovered';
    if (
        previous?.state === 'recovered' &&
        daysBetween(previous.since, today) < method.recoveredHoldDays
    )
        return 'recovered';
    if (facts.firstShipmentDaysAgo !== null && facts.firstShipmentDaysAgo <= method.newWithinDays)
        return 'new';
    if (
        facts.amountPreviousMinor > 0 &&
        facts.amountCurrentMinor * 100 < facts.amountPreviousMinor * method.decliningPercent
    )
        return 'declining';
    return 'active';
}

export interface CounterpartyFact {
    lastShipmentDate: Date | null;
    firstShipmentDate: Date | null;
    amountCurrentMinor: number;
    amountPreviousMinor: number;
}

// A partner is active when any counterparty is: the latest shipment, the earliest first shipment and the summed sales.
export function rollUpPartnerFacts(
    parts: readonly CounterpartyFact[],
    today: string,
): PartnerLifecycleFacts {
    let last: number | null = null;
    let first: number | null = null;
    let current = 0;
    let previous = 0;
    for (const part of parts) {
        const l = part.lastShipmentDate?.getTime() ?? null;
        const f = part.firstShipmentDate?.getTime() ?? null;
        if (l !== null && (last === null || l > last)) last = l;
        if (f !== null && (first === null || f < first)) first = f;
        current += part.amountCurrentMinor;
        previous += part.amountPreviousMinor;
    }
    const ago = (at: number | null): number | null =>
        at === null
            ? null
            : Math.max(0, daysBetween(new Date(at).toISOString().slice(0, 10), today));
    return {
        daysSinceLast: ago(last),
        firstShipmentDaysAgo: ago(first),
        amountCurrentMinor: current,
        amountPreviousMinor: previous,
    };
}
