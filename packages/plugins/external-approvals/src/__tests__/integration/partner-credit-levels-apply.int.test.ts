import { describe, expect, it } from 'vitest';
import { withAggregateLock } from 'shared';

import {
    contractRow,
    ctx,
    decide,
    h,
    input,
    lines,
    partnerRow,
    requests,
    sql,
    useLevelsHarness,
} from './partner-credit-levels-kit';

// Real Postgres: one partner request carries the contract figures; the partner lock decides filing and apply races.
useLevelsHarness('external_partner_credit_levels_apply');

describe('applying the approved request', () => {
    async function fileAndAccept(over: Record<string, unknown> = {}): Promise<number> {
        const saved = await h.service.request(ctx, input({ requestedAmount: '12000', ...over }));
        return Number(saved.id);
    }

    it('writes the partner and every contract line in one transaction, once', async () => {
        const id = await fileAndAccept({
            contractLines: lines(
                { contractId: '1', requestedLimit: '1200', requestedTermDays: 45 },
                { contractId: '3', requestedLimit: '2500' },
            ),
        });
        expect(await decide(id)).toEqual({ applied: true });
        expect(await partnerRow()).toMatchObject({
            creditLimitAmount: '12000.00',
            creditTermDays: 90,
        });
        expect(await contractRow(1)).toMatchObject({
            creditLimit: '1200.00',
            debtDaysLimit: 45,
            version: 2,
        });
        expect(await contractRow(3)).toMatchObject({
            creditLimit: '2500.00',
            debtDaysLimit: 40,
            version: 2,
        });
        expect(await contractRow(2)).toMatchObject({ creditLimit: '500', version: 1 });
        expect(h.published).toHaveLength(2);
        expect(await decide(id)).toMatchObject({
            applied: false,
            reason: expect.stringMatching(/already approved/),
        });
        expect(await contractRow(1)).toMatchObject({ version: 2 });
        expect(h.published).toHaveLength(2);
    });

    it('is atomic: a failing contract write rolls the partner and the other contract back', async () => {
        const id = await fileAndAccept({
            contractLines: lines(
                { contractId: '1', requestedLimit: '1200' },
                { contractId: '3', requestedLimit: '2500' },
            ),
        });
        await sql(
            `CREATE OR REPLACE FUNCTION fail_c3() RETURNS trigger AS $$ BEGIN RAISE EXCEPTION 'boom'; END $$ LANGUAGE plpgsql`,
        );
        await sql(
            `CREATE TRIGGER fail_contract_2 BEFORE UPDATE ON contract FOR EACH ROW WHEN (OLD.id = 3) EXECUTE FUNCTION fail_c3()`,
        );
        await expect(decide(id)).rejects.toThrow(/boom/);
        expect(await partnerRow()).toMatchObject({ creditLimitAmount: '10000.00' });
        expect(await contractRow(1)).toMatchObject({ creditLimit: '1000', version: 1 });
        expect((await requests())[0].status).toBe('submitted');
        await sql(`DROP TRIGGER fail_contract_2 ON contract`);
        expect(await decide(id)).toEqual({ applied: true });
    });

    it('goes stale and writes nothing when a contract figure changed since the request', async () => {
        const id = await fileAndAccept();
        await sql(`UPDATE contract SET "creditLimit" = '1100' WHERE id = 1`);
        expect(await decide(id)).toMatchObject({ applied: false, stale: true });
        expect(await partnerRow()).toMatchObject({ creditLimitAmount: '10000.00' });
        const [row] = await sql<{ status: string; stale: { code: string; facts: unknown[] } }>(
            `SELECT status, payload->'stale' AS stale FROM partner_credit_change_request`,
        );
        expect(row).toMatchObject({
            status: 'stale',
            stale: {
                code: 'BASELINE_CHANGED',
                facts: [{ figure: 'amount', contractNumber: 'k-main' }],
            },
        });
    });

    it('goes stale when an untouched counterparty grew past the partner amount', async () => {
        const id = await fileAndAccept({ requestedAmount: '5000' });
        await sql(`UPDATE contract SET "creditLimit" = '4000' WHERE id = 3`);
        expect(await decide(id)).toMatchObject({ applied: false, stale: true });
        expect(
            (
                await sql<{ stale: { code: string } }>(
                    `SELECT payload->'stale' AS stale FROM partner_credit_change_request`,
                )
            )[0].stale.code,
        ).toBe('CAP_EXCEEDED');
    });

    it('concurrent writer: an apply waiting on the partner lock judges the contract figures the other writer committed', async () => {
        const id = await fileAndAccept();
        let applied: ReturnType<typeof decide> | undefined;
        await withAggregateLock(h.connection, ctx, 'contract-limit-partner:1', async () => {
            applied = decide(id);
            await new Promise(r => setTimeout(r, 400));
            await sql(`UPDATE contract SET "debtDaysLimit" = 31 WHERE id = 1`);
        });
        expect(await applied).toMatchObject({ applied: false, stale: true });
        expect(await contractRow(1)).toMatchObject({ debtDaysLimit: 31, version: 1 });
    });
});
