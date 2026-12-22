import { describe, expect, it } from 'vitest';

import {
    buildStuckBody,
    buildStuckCloseBody,
    episodeKeyOf,
    factHash,
    sanitizeStuckError,
    type ExchangeStuckFact,
} from '../../exchange-stuck/exchange-stuck-body';
import { actionTaskViolations } from '../../request-contract/request-contract';

const fact: ExchangeStuckFact = {
    subjectType: 'outbox',
    name: 'OrderSubmitted',
    stuckCount: 3,
    maxRetryCount: 7,
    oldestAgeMinutes: 95,
    lastError: 'broker unavailable',
};
const body = (extra: Record<string, unknown> = {}): Record<string, unknown> => ({
    ...buildStuckBody({
        sourceId: 'mivend',
        businessKey: 'outbox:OrderSubmitted:2026-12-22',
        revision: 1,
        fact,
        episodeStartedAt: new Date('2026-12-22T08:00:00Z'),
        documentUrl: 'https://manager.example.com/settings/integration-health',
    }),
    ...extra,
});

describe('exchange stuck row request', () => {
    it('builds a body the contract accepts, with no assignee or department', () => {
        const built = body();
        expect(actionTaskViolations(built)).toEqual([]);
        expect(built).not.toHaveProperty('assignee');
        expect(built).not.toHaveProperty('department');
        expect(built.exchangeStuckRow).toMatchObject({ stuckCount: 3, subjectType: 'outbox' });
    });

    it('builds a closing body the contract accepts', () => {
        const close = buildStuckCloseBody({ sourceId: 'mivend', businessKey: 'k', revision: 2 });
        expect(actionTaskViolations(close)).toEqual([]);
        expect(close).toMatchObject({ closed: true, kind: 'exchange.stuck-row' });
    });

    it.each<[string, Record<string, unknown>]>([
        ['an assignee', { assignee: { system: 'erp', id: 'u1' } }],
        ['a department', { department: { id: 'd1', name: 'D' } }],
        ['no payload', { exchangeStuckRow: undefined }],
    ])('is refused with %s', (_name, extra) => {
        expect(actionTaskViolations(body(extra)).length).toBeGreaterThan(0);
    });

    it('refuses the payload on another kind', () => {
        expect(actionTaskViolations(body({ kind: 'partner.followup' })).length).toBeGreaterThan(0);
    });

    it('keeps the business key within the limit', () => {
        expect(episodeKeyOf('outbox:OrderSubmitted', '2026-12-22')).toBe(
            'outbox:OrderSubmitted:2026-12-22',
        );
        expect(episodeKeyOf(`outbox:${'x'.repeat(300)}`, '2026-12-22')).toHaveLength(128);
    });

    it('hashes count and error but not retries or age', () => {
        const same = factHash({ ...fact, maxRetryCount: 99, oldestAgeMinutes: 500 });
        expect(same).toBe(factHash(fact));
        expect(factHash({ ...fact, stuckCount: 4 })).not.toBe(factHash(fact));
        expect(factHash({ ...fact, lastError: 'other' })).not.toBe(factHash(fact));
        const inbox = { ...fact, changeKey: 2 };
        expect(factHash({ ...inbox, stuckCount: 40 })).toBe(factHash(inbox));
        expect(factHash({ ...inbox, changeKey: 3 })).not.toBe(factHash(inbox));
    });
});

describe('stuck error text', () => {
    it.each([
        ['https://user:pw@host.example.com/path?token=abc', '[url]'],
        ['failed for buyer@example.com', '[email]'],
        ['Authorization: Bearer abc.def.ghi', '[secret]'],
        ['password=hunter2 rejected', 'password=[secret]'],
        ['key AKIAIOSFODNN7EXAMPLEKEY1234567890ab', '[secret]'],
        ['phone 79001234567 bad', '[number]'],
        ['Key (email)=(a@b.c) exists', '(email)=(…)'],
        ['connect ECONNREFUSED 10.1.2.3:9092', '[address]'],
        ['getaddrinfo ENOTFOUND kafka-1.internal', '[address]'],
        ['timeout broker-2.internal:9092', '[address]'],
    ])('masks %s', (input, marker) => {
        const out = sanitizeStuckError(input);
        expect(out).toContain(marker);
        expect(out).not.toMatch(
            /hunter2|buyer@|79001234567|user:pw|abc\.def|10\.1\.2|kafka-1|broker-2/,
        );
    });

    it('clips to the limit and accepts empty input', () => {
        expect(sanitizeStuckError('a '.repeat(2000))).toHaveLength(1000);
        expect(sanitizeStuckError(null)).toBe('');
    });
});
