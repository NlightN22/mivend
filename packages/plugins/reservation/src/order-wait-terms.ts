import type { PlacementRoute } from 'shared';

const DAY_MS = 86_400_000;

export interface WaitReserve {
    creationMethod: string;
    reservedAt: Date;
    expiresAt: Date;
}

export interface WaitTermFacts {
    now: Date;
    orderState: string;
    reservationState: string | null;
    approvalState: string | null;
    isExternal: boolean;
    erpOrderId: string | null;
    placedAt: Date | null;
    route: PlacementRoute | null;
    placementReserveDays: number | null;
    defaultDays: number;
    ceilingDays: number;
    prepaid: boolean;
    settledPayment: boolean;
    activeReserves: WaitReserve[];
    failureReason: string | null;
    exportDataWaitDays: number;
    warningDays: number;
    softHoldUntil: Date | null;
    termRequestSubmitted: boolean;
    endReminderDays: number;
    prepaidReleaseAfterEndDays: number;
}

export type WaitTermKind =
    | 'confirmation-wait'
    | 'cancel-warning'
    | 'reserve'
    | 'end-reminder'
    | 'prepaid-release'
    | 'soft-hold';

export type WaitTermSource =
    | 'plugin-default'
    | 'export-data-wait'
    | 'branch-prepayment-days'
    | 'typed-by-manager'
    | 'approved-request'
    | 'settled-payment'
    | 'soft-hold-setting';

export interface WaitTerm {
    kind: WaitTermKind;
    days: number | null;
    endsAt: Date | null;
    source: WaitTermSource;
    limitDays: number | null;
    dependsOn: string[];
}

export interface OrderWaitTerms {
    terms: WaitTerm[];
    autoCancelAt: Date | null;
    autoCancelReason: string | null;
}

const addDays = (from: Date, days: number): Date => new Date(from.getTime() + days * DAY_MS);

function reserveSource(method: string, facts: WaitTermFacts): WaitTermSource {
    if (method === 'manual') return 'typed-by-manager';
    if (method === 'external-approval') return 'approved-request';
    if (method === 'auto-prepaid') return 'settled-payment';
    return facts.route === 'erp-now' && facts.placementReserveDays !== null
        ? 'branch-prepayment-days'
        : 'plugin-default';
}

function reserveTerm(facts: WaitTermFacts, rows: WaitReserve[]): WaitTerm {
    const endsAt = new Date(Math.max(...rows.map(r => r.expiresAt.getTime())));
    const startedAt = new Date(Math.min(...rows.map(r => r.reservedAt.getTime())));
    const method = rows[0]!.creationMethod;
    const automatic = method === 'auto-trust-rule' || method === 'auto-prepaid';
    return {
        kind: 'reserve',
        days: Math.round((endsAt.getTime() - startedAt.getTime()) / DAY_MS),
        endsAt,
        source: reserveSource(method, facts),
        limitDays: automatic ? facts.ceilingDays : null,
        dependsOn: automatic ? ['route', 'payment-kind', 'branch-ceiling'] : ['approval'],
    };
}

const QUEUE_STATES = ['AWAITING_CONFIRMATION', 'FAILED', 'RELEASED'];

// The term an unreserved order waits from placement: export data failures longer, an erp-now order by its route.
function queueWait(facts: WaitTermFacts): {
    days: number;
    source: WaitTermSource;
    dependsOn: string[];
} {
    if (facts.failureReason === 'ERP_EXPORT_DATA_MISSING') {
        return {
            days: facts.exportDataWaitDays,
            source: 'export-data-wait',
            dependsOn: ['placement-date', 'failure-reason', 'approval'],
        };
    }
    if (facts.route === 'erp-now' && facts.placementReserveDays !== null) {
        return {
            days: facts.placementReserveDays,
            source: 'branch-prepayment-days',
            dependsOn: ['placement-date', 'route', 'approval'],
        };
    }
    return {
        days: facts.defaultDays,
        source: 'plugin-default',
        dependsOn: ['placement-date', 'reservation-state', 'approval'],
    };
}

// The held-order sweep and the reserve deadline enforce these terms (docs/reservation-policy.md); this only reads them.
export function orderWaitTerms(facts: WaitTermFacts): OrderWaitTerms {
    const none: OrderWaitTerms = { terms: [], autoCancelAt: null, autoCancelReason: null };
    if (facts.orderState === 'Cancelled') return none;

    const terms: WaitTerm[] = [];
    let autoCancelAt: Date | null = null;
    let autoCancelReason: string | null = null;
    const ours = !facts.isExternal && !facts.erpOrderId;

    if (facts.activeReserves.length > 0) {
        const methods = [...new Set(facts.activeReserves.map(r => r.creationMethod))];
        for (const method of methods) {
            const rows = facts.activeReserves.filter(r => r.creationMethod === method);
            const term = reserveTerm(facts, rows);
            terms.push(term);
            if (term.endsAt && facts.endReminderDays > 0) {
                terms.push({
                    kind: 'end-reminder',
                    days: facts.endReminderDays,
                    endsAt: addDays(term.endsAt, -facts.endReminderDays),
                    source: 'plugin-default',
                    limitDays: null,
                    dependsOn: ['reserve-end'],
                });
            }
            if (method === 'auto-prepaid' && term.endsAt) {
                terms.push({
                    kind: 'prepaid-release',
                    days: facts.prepaidReleaseAfterEndDays,
                    endsAt: addDays(term.endsAt, facts.prepaidReleaseAfterEndDays),
                    source: 'plugin-default',
                    limitDays: null,
                    dependsOn: ['reserve-end', 'payment-kind'],
                });
            }
        }
        const last = terms.find(t => t.kind === 'reserve');
        if (ours && !facts.prepaid && !facts.settledPayment && last?.endsAt) {
            autoCancelAt = last.endsAt;
            autoCancelReason = 'reserve-expired';
        }
        return { terms, autoCancelAt, autoCancelReason };
    }

    const frozenByApproval =
        facts.approvalState === 'AWAITING_APPROVAL' ||
        facts.termRequestSubmitted ||
        (facts.approvalState === 'NEEDS_MANAGER_DECISION' &&
            facts.softHoldUntil !== null &&
            facts.softHoldUntil > facts.now);
    if (facts.softHoldUntil && facts.softHoldUntil > facts.now) {
        terms.push({
            kind: 'soft-hold',
            days: null,
            endsAt: facts.softHoldUntil,
            source: 'soft-hold-setting',
            limitDays: null,
            dependsOn: ['approval'],
        });
    }
    const queued =
        QUEUE_STATES.includes(facts.reservationState ?? '') &&
        facts.placedAt !== null &&
        !facts.settledPayment &&
        ours;
    if (queued && facts.placedAt) {
        const wait = queueWait(facts);
        const endsAt = addDays(facts.placedAt, wait.days);
        terms.push({
            kind: 'confirmation-wait',
            days: wait.days,
            endsAt,
            source: wait.source,
            limitDays: null,
            dependsOn: wait.dependsOn,
        });
        if (!frozenByApproval) {
            autoCancelAt = endsAt;
            autoCancelReason = 'held-order-expired';
            terms.push({
                kind: 'cancel-warning',
                days: facts.warningDays,
                endsAt: addDays(endsAt, -facts.warningDays),
                source: 'plugin-default',
                limitDays: null,
                dependsOn: ['confirmation-wait'],
            });
        }
    }
    return { terms, autoCancelAt, autoCancelReason };
}
