import { describe, expect, it } from 'vitest';

import {
    decide,
    groupSegment,
    needsTurnover,
    reportRow,
    reportToken,
    turnoverTiers,
    type CounterpartyFact,
    type OpenPrimary,
    type PartnerCase,
    type TurnoverBook,
} from '../../partner-territory/primary-resolution/primary-resolution-rules';

const DAY = '2027-01-01';
const b2b = (assigneeId: string | null, validFrom = '2026-01-01'): OpenPrimary => ({
    memberId: 1,
    territoryId: 10,
    validFrom,
    segment: 'b2b',
    assigneeId,
});
const b2c = (assigneeId: string | null, validFrom = '2026-01-01'): OpenPrimary => ({
    memberId: 2,
    territoryId: 20,
    validFrom,
    segment: 'b2c',
    assigneeId,
});
const cp = (id: string, manager: string | null, group: string | null = null): CounterpartyFact => ({
    erpId: `erp-${id}`,
    managerAdminId: manager,
    groupName: group,
});
const partner = (over: Partial<PartnerCase>): PartnerCase => ({
    partnerId: 1,
    primaries: [b2b('A'), b2c('B')],
    ownerAdminId: null,
    counterparties: [],
    ...over,
});
const book = (entries: Array<[string, Record<string, number>]>): TurnoverBook =>
    new Map(entries.map(([erp, byCurrency]) => [erp, new Map(Object.entries(byCurrency))]));

function keptOf(result: ReturnType<typeof decide>): [number, number] | string {
    return result.kind === 'resolved' ? [result.rule, result.kept.territoryId] : result.kind;
}

describe('rule 1: the territory assignee is the partner owner', () => {
    it('keeps the territory of the owner', () => {
        expect(keptOf(decide(partner({ ownerAdminId: 'B' }), new Map(), DAY))).toEqual([1, 20]);
    });
    it('does not decide when both or none match', () => {
        const both = partner({ ownerAdminId: 'A', primaries: [b2b('A'), b2c('A')] });
        expect(keptOf(decide(both, new Map(), DAY))).toEqual([4, 20]);
        expect(keptOf(decide(partner({ ownerAdminId: 'Z' }), new Map(), DAY))).toEqual([4, 20]);
    });
});

describe('rule 2: managers of the counterparties by turnover', () => {
    const counterparties = [cp('u1', 'A'), cp('u2', 'B')];
    it('follows the counterparty with the larger turnover', () => {
        const sales = book([
            ['erp-u1', { RUB: 10 }],
            ['erp-u2', { RUB: 500 }],
        ]);
        expect(keptOf(decide(partner({ counterparties }), sales, DAY))).toEqual([2, 20]);
    });
    it('skips a top counterparty whose manager matches neither or both territories', () => {
        const sales = book([
            ['erp-u3', { RUB: 900 }],
            ['erp-u1', { RUB: 5 }],
        ]);
        const list = [cp('u3', 'Z'), cp('u1', 'A')];
        expect(keptOf(decide(partner({ counterparties: list }), sales, DAY))).toEqual([2, 10]);
    });
    it('falls to the next rule when equal-turnover counterparties point to different territories', () => {
        const sales = book([
            ['erp-u1', { RUB: 7 }],
            ['erp-u2', { RUB: 7 }],
        ]);
        expect(keptOf(decide(partner({ counterparties }), sales, DAY))).toEqual([4, 20]);
        expect(keptOf(decide(partner({ counterparties }), book([]), DAY))).toEqual([4, 20]);
    });
    it('decides when the tied counterparties all point to one territory or only one points anywhere', () => {
        const sales = book([
            ['erp-u1', { RUB: 7 }],
            ['erp-u3', { RUB: 7 }],
            ['erp-u4', { RUB: 7 }],
        ]);
        const same = [cp('u1', 'A'), cp('u3', 'A')];
        expect(keptOf(decide(partner({ counterparties: same }), sales, DAY))).toEqual([2, 10]);
        const one = [cp('u4', 'Z'), cp('u1', 'A')];
        expect(keptOf(decide(partner({ counterparties: one }), sales, DAY))).toEqual([2, 10]);
    });
    it('a single leader decides even when the tier below is split', () => {
        const sales = book([
            ['erp-u1', { RUB: 9 }],
            ['erp-u2', { RUB: 3 }],
            ['erp-u3', { RUB: 3 }],
        ]);
        const list = [cp('u2', 'B'), cp('u3', 'A'), cp('u1', 'A')];
        expect(keptOf(decide(partner({ counterparties: list }), sales, DAY))).toEqual([2, 10]);
    });
    it('groups counterparties into tiers of equal amount, largest first, in one currency', () => {
        const list = [cp('u1', 'A'), cp('u2', 'B'), cp('u3', 'B')];
        const sales = book([
            ['erp-u1', { RUB: 100, USD: 1 }],
            ['erp-u2', { USD: 50 }],
            ['erp-u3', { RUB: 100 }],
        ]);
        const ids = (tiers: CounterpartyFact[][]): string[][] =>
            tiers.map(t => t.map(c => c.erpId));
        expect(ids(turnoverTiers(list, sales))).toEqual([['erp-u1', 'erp-u3'], ['erp-u2']]);
    });
    it('falls to rule 3 and marks the partner degraded when turnover is unavailable', () => {
        const groups = [cp('u1', 'A', 'B2C Town'), cp('u2', 'B', 'B2C Town')];
        const result = decide(partner({ counterparties: groups }), null, DAY);
        expect(result).toMatchObject({ kind: 'resolved', rule: 3, degraded: true });
    });
    it('is not degraded when no counterparty has a manager', () => {
        expect(decide(partner({ counterparties: [cp('u1', null)] }), null, DAY)).toMatchObject({
            kind: 'resolved',
            rule: 4,
            degraded: false,
        });
    });
});

describe('rule 3: the counterparty group', () => {
    it('parses the segment from the group name', () => {
        expect(groupSegment('B2B Town')).toBe('b2b');
        expect(groupSegment('b2c town')).toBe('b2c');
        expect(groupSegment('B2B B2C')).toBeNull();
        expect(groupSegment('Retail')).toBeNull();
        expect(groupSegment(null)).toBeNull();
    });
    it('follows the majority and falls through on a tie', () => {
        const many = [cp('u1', null, 'B2B X'), cp('u2', null, 'B2B X'), cp('u3', null, 'B2C X')];
        expect(keptOf(decide(partner({ counterparties: many }), new Map(), DAY))).toEqual([3, 10]);
        const tie = [cp('u1', null, 'B2B X'), cp('u2', null, 'B2C X')];
        expect(keptOf(decide(partner({ counterparties: tie }), new Map(), DAY))).toEqual([4, 20]);
    });
});

describe('rule 4 and refusals', () => {
    it('keeps the B2C territory when nothing else decides', () => {
        expect(keptOf(decide(partner({}), new Map(), DAY))).toEqual([4, 20]);
    });
    it('is unresolved when the pair is not one B2B and one B2C territory', () => {
        const two = partner({ primaries: [{ ...b2b(null), segment: null }, b2c(null)] });
        expect(keptOf(decide(two, new Map(), DAY))).toEqual('unresolved');
    });
    it('refuses a future-dated or same-day membership and a count other than two', () => {
        const future = partner({ primaries: [b2b('A', DAY), b2c('B')] });
        expect(decide(future, new Map(), DAY)).toEqual({ kind: 'refused', reason: 'FUTURE_DATED' });
        const three = partner({ primaries: [b2b('A'), b2c('B'), b2c('C')] });
        expect(decide(three, new Map(), DAY)).toMatchObject({ reason: 'NOT_TWO_OPEN_PRIMARIES' });
    });
    it('asks for turnover only when rule 1 does not decide and a manager exists', () => {
        const list = [cp('u1', 'A')];
        expect(needsTurnover(partner({ counterparties: list }), DAY)).toBe(true);
        expect(needsTurnover(partner({ counterparties: list, ownerAdminId: 'A' }), DAY)).toBe(
            false,
        );
        expect(needsTurnover(partner({ counterparties: [cp('u1', null)] }), DAY)).toBe(false);
    });
});

describe('the report', () => {
    it('is stable, and its token changes with any decision', () => {
        const input = partner({ ownerAdminId: 'B' });
        const a = reportRow(input, decide(input, new Map(), DAY));
        const again = reportRow(input, decide(input, new Map(), DAY));
        expect(reportToken([a])).toBe(reportToken([again]));
        const other = partner({ ownerAdminId: 'A' });
        expect(reportToken([reportRow(other, decide(other, new Map(), DAY))])).not.toBe(
            reportToken([a]),
        );
    });
});
