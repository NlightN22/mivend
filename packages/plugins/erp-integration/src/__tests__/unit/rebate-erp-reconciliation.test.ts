import { describe, expect, it } from 'vitest';

import {
    anomaliesOf,
    oldestUnansweredDays,
    stateOf,
    summarize,
    type SettlementFacts,
} from '../../rebate-erp-reconciliation';

const NOW = new Date('2027-04-30T12:00:00Z');
const daysAgo = (n: number): Date => new Date(NOW.getTime() - n * 86_400_000);

const facts = (over: Partial<SettlementFacts> = {}): SettlementFacts => ({
    uuid: '11111111-1111-4111-8111-111111111111',
    number: '3000000001',
    kind: 'regular',
    transferStatus: 'not_sent',
    note: null,
    currency: 'USD',
    amount: 20_000,
    periodTo: '2027-03-31',
    partnerId: '1',
    partnerName: 'Partner',
    recipientLeft: false,
    outboxStatus: 'published',
    sentAt: daysAgo(3),
    sentVersion: 1,
    sentAmount: 20_000,
    sentAmountVariants: 1,
    answeredVersion: null,
    ...over,
});

describe('exchange state', () => {
    it.each([
        [{}, 'sent'],
        [{ outboxStatus: 'pending' as const, sentAt: null }, 'notSent'],
        [{ outboxStatus: null, sentAt: null }, 'notSent'],
        [{ outboxStatus: null, sentAt: null, recipientLeft: true }, 'blocked'],
        [{ transferStatus: 'accepted' }, 'accepted'],
        [{ transferStatus: 'posted' }, 'posted'],
        [{ transferStatus: 'rejected' }, 'rejected'],
    ])('%j is %s', (over, state) => {
        expect(stateOf(facts(over))).toBe(state);
    });

    it('keeps an answered settlement answered even when the recipient has left', () => {
        expect(stateOf(facts({ transferStatus: 'posted', recipientLeft: true }))).toBe('posted');
    });
});

describe('anomalies', () => {
    it('lists no anomaly for a fresh sent settlement or an accepted one', () => {
        expect(anomaliesOf(facts(), NOW, 14)).toEqual([]);
        expect(
            anomaliesOf(facts({ transferStatus: 'accepted', answeredVersion: 1 }), NOW, 14),
        ).toEqual([]);
    });

    it('flags a settlement sent N days ago and not answered, from the Nth day', () => {
        expect(anomaliesOf(facts({ sentAt: daysAgo(13) }), NOW, 14)).toEqual([]);
        expect(anomaliesOf(facts({ sentAt: daysAgo(14) }), NOW, 14)).toEqual([
            { kind: 'unanswered', detail: '14' },
        ]);
    });

    it('never calls a not yet published or a blocked settlement unanswered', () => {
        const queued = facts({ outboxStatus: 'pending', sentAt: null });
        expect(anomaliesOf(queued, NOW, 1)).toEqual([]);
        expect(anomaliesOf(facts({ ...queued, recipientLeft: true }), NOW, 1)).toEqual([]);
    });

    it('flags a rejected settlement with the ERP reason', () => {
        expect(
            anomaliesOf(facts({ transferStatus: 'rejected', note: 'invalid' }), NOW, 14),
        ).toEqual([{ kind: 'rejected', detail: 'invalid' }]);
    });

    it('flags an answer about another version than the last one sent', () => {
        expect(
            anomaliesOf(
                facts({ answeredVersion: 1, sentVersion: 2, transferStatus: 'accepted' }),
                NOW,
                14,
            ),
        ).toEqual([{ kind: 'versionMismatch', detail: '1/2' }]);
    });

    it('flags a sent amount that differs from the current one', () => {
        expect(anomaliesOf(facts({ sentAmount: 19_000 }), NOW, 14)).toEqual([
            { kind: 'amountChanged', detail: '19000/20000' },
        ]);
    });

    it('flags one version sent with different amounts', () => {
        expect(anomaliesOf(facts({ sentAmountVariants: 2 }), NOW, 14)).toEqual([
            { kind: 'duplicate', detail: '2' },
        ]);
    });

    it('reports several anomalies of one settlement separately', () => {
        const kinds = anomaliesOf(
            facts({ transferStatus: 'rejected', sentAmount: 1, sentAmountVariants: 3 }),
            NOW,
            14,
        ).map(a => a.kind);
        expect(kinds).toEqual(['rejected', 'amountChanged', 'duplicate']);
    });
});

describe('summary', () => {
    it('counts and sums by month, kind, currency and state, recovery apart', () => {
        const rows = summarize([
            facts(),
            facts({ uuid: 'b', amount: 5_000, sentAt: daysAgo(10) }),
            facts({ uuid: 'c', kind: 'recovery', amount: -3_000, transferStatus: 'posted' }),
            facts({ uuid: 'd', periodTo: '2027-02-28', outboxStatus: null, sentAt: null }),
        ]);
        expect(rows).toEqual([
            {
                period: '2027-03',
                kind: 'recovery',
                currency: 'USD',
                state: 'posted',
                count: 1,
                amount: -3_000,
                oldestSentAt: null,
            },
            {
                period: '2027-03',
                kind: 'regular',
                currency: 'USD',
                state: 'sent',
                count: 2,
                amount: 25_000,
                oldestSentAt: daysAgo(10),
            },
            {
                period: '2027-02',
                kind: 'regular',
                currency: 'USD',
                state: 'notSent',
                count: 1,
                amount: 20_000,
                oldestSentAt: null,
            },
        ]);
    });

    it('reports the age of the oldest unanswered settlement, none when nothing waits', () => {
        expect(
            oldestUnansweredDays(
                [facts({ sentAt: daysAgo(20) }), facts({ sentAt: daysAgo(2) })],
                NOW,
            ),
        ).toBe(20);
        expect(oldestUnansweredDays([facts({ transferStatus: 'posted' })], NOW)).toBeNull();
    });
});
