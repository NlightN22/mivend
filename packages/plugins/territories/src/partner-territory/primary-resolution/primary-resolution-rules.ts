import { createHash } from 'node:crypto';

export type Segment = 'b2b' | 'b2c';
export type Rule = 1 | 2 | 3 | 4;

export interface OpenPrimary {
    memberId: number;
    territoryId: number;
    validFrom: string;
    segment: Segment | null;
    assigneeId: string | null;
}

export interface CounterpartyFact {
    erpId: string;
    managerAdminId: string | null;
    groupName: string | null;
}

export interface PartnerCase {
    partnerId: number;
    primaries: OpenPrimary[];
    ownerAdminId: string | null;
    counterparties: CounterpartyFact[];
}

// Net sales per counterparty ERP id and currency code; null when the analytics service did not answer.
export type TurnoverBook = Map<string, Map<string, number>>;

export type RefusalReason = 'NOT_TWO_OPEN_PRIMARIES' | 'FUTURE_DATED';
export type Decision =
    | {
          kind: 'resolved';
          rule: Rule;
          degraded: boolean;
          kept: OpenPrimary;
          closed: OpenPrimary;
      }
    | { kind: 'unresolved'; degraded: boolean }
    | { kind: 'refused'; reason: RefusalReason };

export function groupSegment(name: string | null): Segment | null {
    if (!name) return null;
    const upper = name.toUpperCase();
    const b2b = /\bB2B\b/.test(upper);
    const b2c = /\bB2C\b/.test(upper);
    if (b2b === b2c) return null;
    return b2b ? 'b2b' : 'b2c';
}

// One match among the two territories decides; none or both does not.
function onlyMatch(primaries: OpenPrimary[], admin: string | null): OpenPrimary | null {
    if (admin === null) return null;
    const hits = primaries.filter(p => p.assigneeId === admin);
    return hits.length === 1 ? hits[0] : null;
}

// The currency of the largest single counterparty amount; counterparties group into tiers of equal amount, largest first.
export function turnoverTiers(
    counterparties: CounterpartyFact[],
    book: TurnoverBook,
): CounterpartyFact[][] {
    let currency: string | null = null;
    let best = -Infinity;
    for (const cp of counterparties) {
        for (const [code, amount] of book.get(cp.erpId) ?? []) {
            if (amount > best || (amount === best && currency !== null && code < currency)) {
                best = amount;
                currency = code;
            }
        }
    }
    const amountOf = (cp: CounterpartyFact): number =>
        currency === null ? 0 : (book.get(cp.erpId)?.get(currency) ?? 0);
    const tiers = new Map<number, CounterpartyFact[]>();
    for (const cp of counterparties)
        tiers.set(amountOf(cp), [...(tiers.get(amountOf(cp)) ?? []), cp]);
    return [...tiers.entries()].sort(([x], [y]) => y - x).map(([, tier]) => tier);
}

// The first tier whose managers point anywhere decides only when they all point to the same territory; a split tier goes to the next rule.
function byManagers(
    primaries: OpenPrimary[],
    counterparties: CounterpartyFact[],
    book: TurnoverBook,
): OpenPrimary | null {
    for (const tier of turnoverTiers(counterparties, book)) {
        const hits = new Set(
            tier.flatMap(cp => {
                const hit = onlyMatch(primaries, cp.managerAdminId);
                return hit ? [hit] : [];
            }),
        );
        if (hits.size === 1) return [...hits][0];
        if (hits.size > 1) return null;
    }
    return null;
}

function byGroups(
    primaries: OpenPrimary[],
    counterparties: CounterpartyFact[],
): OpenPrimary | null {
    const count = { b2b: 0, b2c: 0 };
    for (const cp of counterparties) {
        const segment = groupSegment(cp.groupName);
        if (segment) count[segment] += 1;
    }
    if (count.b2b === count.b2c) return null;
    const segment: Segment = count.b2b > count.b2c ? 'b2b' : 'b2c';
    const hits = primaries.filter(p => p.segment === segment);
    return hits.length === 1 ? hits[0] : null;
}

export function decide(input: PartnerCase, book: TurnoverBook | null, runDate: string): Decision {
    const { primaries, counterparties } = input;
    if (primaries.length !== 2) return { kind: 'refused', reason: 'NOT_TWO_OPEN_PRIMARIES' };
    if (primaries.some(p => p.validFrom >= runDate)) {
        return { kind: 'refused', reason: 'FUTURE_DATED' };
    }
    const resolved = (kept: OpenPrimary, rule: Rule, degraded: boolean): Decision => ({
        kind: 'resolved',
        rule,
        degraded,
        kept,
        closed: primaries.find(p => p !== kept) as OpenPrimary,
    });
    const owner = onlyMatch(primaries, input.ownerAdminId);
    if (owner) return resolved(owner, 1, false);
    const managed = counterparties.some(cp => cp.managerAdminId !== null);
    const degraded = managed && book === null;
    const turnover = managed && book !== null ? byManagers(primaries, counterparties, book) : null;
    if (turnover) return resolved(turnover, 2, false);
    const group = byGroups(primaries, counterparties);
    if (group) return resolved(group, 3, degraded);
    const fallback = primaries.filter(p => p.segment === 'b2c');
    if (fallback.length === 1 && primaries.some(p => p.segment === 'b2b')) {
        return resolved(fallback[0], 4, degraded);
    }
    return { kind: 'unresolved', degraded };
}

export interface ReportRow {
    partnerId: number;
    keptTerritoryId: number | null;
    closedTerritoryId: number | null;
    closedMemberId: number | null;
    rule: Rule | null;
    degraded: boolean;
    status: 'resolved' | 'unresolved' | RefusalReason;
    territoryIds: number[];
}

export function reportRow(input: PartnerCase, decision: Decision): ReportRow {
    const territoryIds = input.primaries.map(p => p.territoryId).sort((a, b) => a - b);
    if (decision.kind === 'resolved') {
        return {
            partnerId: input.partnerId,
            keptTerritoryId: decision.kept.territoryId,
            closedTerritoryId: decision.closed.territoryId,
            closedMemberId: decision.closed.memberId,
            rule: decision.rule,
            degraded: decision.degraded,
            status: 'resolved',
            territoryIds,
        };
    }
    return {
        partnerId: input.partnerId,
        keptTerritoryId: null,
        closedTerritoryId: null,
        closedMemberId: null,
        rule: null,
        degraded: decision.kind === 'unresolved' && decision.degraded,
        status: decision.kind === 'unresolved' ? 'unresolved' : decision.reason,
        territoryIds,
    };
}

// The confirmation token of a real run: a digest of the whole ordered report the owner looked at.
export function reportToken(rows: readonly ReportRow[]): string {
    const ordered = [...rows].sort((a, b) => a.partnerId - b.partnerId);
    return createHash('sha256')
        .update(
            JSON.stringify(
                ordered.map(r => [
                    r.partnerId,
                    r.keptTerritoryId,
                    r.closedTerritoryId,
                    r.closedMemberId,
                    r.rule,
                    r.degraded,
                    r.status,
                ]),
            ),
        )
        .digest('hex');
}

// Only a partner the owner rule does not settle and whose counterparties have managers reads the turnover.
export function needsTurnover(input: PartnerCase, runDate: string): boolean {
    if (input.primaries.length !== 2 || input.primaries.some(p => p.validFrom >= runDate)) {
        return false;
    }
    return (
        onlyMatch(input.primaries, input.ownerAdminId) === null &&
        input.counterparties.some(cp => cp.managerAdminId !== null)
    );
}
