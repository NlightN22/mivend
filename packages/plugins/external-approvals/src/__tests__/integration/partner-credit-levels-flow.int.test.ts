import { describe, expect, it } from 'vitest';
import { withAggregateLock } from 'shared';

import {
    codeOf,
    ctx,
    h,
    input,
    lines,
    outbox,
    requests,
    sql,
    useLevelsHarness,
} from './partner-credit-levels-kit';

// Real Postgres: one partner request carries the contract figures; the partner lock decides filing and apply races.
useLevelsHarness('external_partner_credit_levels');

describe('filing a request with contract lines', () => {
    it('reads the current figures from the database, derives the counterparty line and queues one outbox row with all levels', async () => {
        const saved = await h.service.request(ctx, input({ requestedAmount: '12000' }));
        expect(saved.payload.lines).toEqual([
            expect.objectContaining({
                kind: 'counterparty',
                externalId: 'cp-1',
                currentAmount: '1500.00',
                requestedAmount: '1700.00',
                currentTermDays: 30,
                requestedTermDays: 45,
            }),
            expect.objectContaining({
                kind: 'contract',
                externalId: 'k-main',
                counterpartyExternalId: 'cp-1',
                currentAmount: '1000.00',
                requestedAmount: '1200.00',
            }),
        ]);
        const rows = await outbox();
        expect(rows).toHaveLength(1);
        const body = rows[0].requestBody.partnerCreditChange;
        expect(body.creditLimit).toEqual({ current: '10000.00', requested: '12000.00' });
        expect(body.counterpartyLines).toHaveLength(1);
        expect(body.contractLines[0]).toMatchObject({ id: 'k-main', counterpartyId: 'cp-1' });
    });

    it('accepts a request with only contract lines and keeps the partner figures', async () => {
        const saved = await h.service.request(ctx, input());
        expect(saved.payload).toMatchObject({
            currentAmount: '10000.00',
            requestedAmount: '10000.00',
        });
    });

    it('refuses with a typed code when a lower level would exceed an upper one, and writes nothing', async () => {
        expect(
            await codeOf(
                h.service.request(
                    ctx,
                    input({ contractLines: lines({ contractId: '2', requestedTermDays: 31 }) }),
                ),
            ),
        ).toBe('CONTRACT_DAYS_ABOVE_COUNTERPARTY');
        expect(
            await codeOf(
                h.service.request(
                    ctx,
                    input({ contractLines: lines({ contractId: '1', requestedLimit: '9000' }) }),
                ),
            ),
        ).toBe('COUNTERPARTY_AMOUNT_ABOVE_PARTNER');
        expect(
            await codeOf(
                h.service.request(
                    ctx,
                    input({ contractLines: lines({ contractId: '1', requestedTermDays: 95 }) }),
                ),
            ),
        ).toBe('COUNTERPARTY_DAYS_ABOVE_PARTNER');
        expect(await requests()).toHaveLength(0);
        expect(await outbox()).toHaveLength(0);
    });

    it('refuses a contract of another partner, an unknown one and one outside the scope, and a request that changes nothing', async () => {
        expect(
            await codeOf(
                h.service.request(
                    ctx,
                    input({ contractLines: lines({ contractId: '4', requestedLimit: '800' }) }),
                ),
            ),
        ).toBe('CREDIT_LINE_OTHER_PARTNER');
        expect(
            await codeOf(
                h.service.request(
                    ctx,
                    input({ contractLines: lines({ contractId: '99', requestedLimit: '800' }) }),
                ),
            ),
        ).toBe('CREDIT_LINE_CONTRACT_NOT_FOUND');
        h.hidden.add(1);
        expect(await codeOf(h.service.request(ctx, input()))).toBe(
            'CREDIT_LINE_CONTRACT_NOT_FOUND',
        );
        h.hidden.clear();
        await expect(
            h.service.request(
                ctx,
                input({ contractLines: lines({ contractId: '1', requestedLimit: '1000' }) }),
            ),
        ).rejects.toThrow(/changes nothing/);
        expect(await requests()).toHaveLength(0);
    });

    it('one open request per partner: a second filing is refused, also when two race', async () => {
        const settled = await Promise.allSettled([
            h.service.request(ctx, input()),
            h.service.request(
                ctx,
                input({ contractLines: lines({ contractId: '3', requestedLimit: '2100' }) }),
            ),
        ]);
        expect(settled.filter(s => s.status === 'fulfilled')).toHaveLength(1);
        const lost = settled.find(s => s.status === 'rejected') as PromiseRejectedResult;
        expect(lost.reason.extensions.code).toBe('CREDIT_REQUEST_ALREADY_OPEN');
        expect(await outbox()).toHaveLength(1);
        expect(await codeOf(h.service.request(ctx, input()))).toBe('CREDIT_REQUEST_ALREADY_OPEN');
        expect(await requests()).toHaveLength(1);
    });

    it('a filing waits for the partner lock and then reads the contract figures another writer committed', async () => {
        let filing: Promise<unknown> | undefined;
        await withAggregateLock(h.connection, ctx, 'contract-limit-partner:1', async () => {
            filing = h.service.request(
                ctx,
                input({ contractLines: lines({ contractId: '1', requestedTermDays: 45 }) }),
            );
            await new Promise(r => setTimeout(r, 300));
            await sql(`UPDATE contract SET "debtDaysLimit" = 50 WHERE id = 1`);
        });
        const saved = (await filing) as {
            payload: { lines: Array<{ kind: string; currentTermDays: number }> };
        };
        expect(saved.payload.lines.find(l => l.kind === 'contract')?.currentTermDays).toBe(50);
    });
});
