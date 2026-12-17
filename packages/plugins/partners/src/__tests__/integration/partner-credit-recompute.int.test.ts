import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Contract } from '@mivend/plugin-counterparty';
import { dropTestSchema, scopedLockKey } from 'shared';

import {
    PartnerCreditApplyService,
    partnerCreditPartnerLockKey,
} from '../../credit-change/partner-credit-apply.service';
import { PartnerCreditLevelsService } from '../../credit-change/partner-credit-levels.service';
import { PartnerCreditStateService } from '../../credit-change/partner-credit-state.service';
import { PartnerCreditChangeRequest } from '../../entities/partner-credit-change-request.entity';
import { PartnerCreditRecomputeService } from '../../partner-credit-recompute.service';
import { creditKit } from './credit-init-kit';
import { createPartnerFixture, type PartnerFixture } from './partner-fixture';

// Real Postgres: initial figures written while a non-credit contract still counted are recomputed without it.
let f: PartnerFixture;
let recompute: PartnerCreditRecomputeService;
let approvals: PartnerCreditApplyService;
const { sql, contract, figures, bare } = creditKit(() => f);

beforeAll(async () => {
    f = await createPartnerFixture('partners_credit_recompute');
    recompute = new PartnerCreditRecomputeService(f.connection, f.scopes, f.credit, f.log);
    approvals = new PartnerCreditApplyService(
        f.connection,
        new PartnerCreditStateService(f.connection),
        f.log,
        new PartnerCreditLevelsService(f.connection, {} as never),
        {} as never,
    );
});
beforeEach(async () => {
    await f.reset();
    await sql(
        `INSERT INTO contract_type_setting (uuid, code, "nonCredit") VALUES (gen_random_uuid(), 'loan-equipment', true)
         ON CONFLICT (code) DO NOTHING`,
    );
});
afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

const EMPTY = { creditLimitAmount: null, creditTermDays: null };
const INFLATED = { creditLimitAmount: '900.00', creditTermDays: 90 };

// The figures as the old code wrote them: the equipment contract counted until its type was flagged.
async function inflated(
    name: string,
    supply: Partial<Contract> | null = { creditLimit: '100', debtDaysLimit: 10 },
): Promise<{ counterpartyId: number; partnerId: number }> {
    const p = await bare(name);
    if (supply) await contract(p.counterpartyId, supply, true);
    await contract(p.counterpartyId, { creditLimit: supply ? '800' : '900', debtDaysLimit: 90 });
    await f.creditBackfill.run(f.ctx, false);
    await sql(
        `UPDATE partner SET "creditTermDays" = 90 WHERE id = $1 AND "creditLimitAmount" = 900`,
        [p.partnerId],
    );
    await sql(
        `UPDATE contract SET "contractType" = 'loan-equipment'
         WHERE "counterpartyId" = $1 AND "debtDaysLimit" = 90`,
        [String(p.counterpartyId)],
    );
    return p;
}

const logs = (partnerId: number): Promise<Array<{ operation: string; reason: string }>> =>
    sql(
        `SELECT operation, reason FROM partner_structure_log WHERE "partnerIds" @> ARRAY[$1::int] ORDER BY id`,
        [partnerId],
    );

describe('recompute of init figures', () => {
    it('a dry run reports the change and writes nothing', async () => {
        const p = await inflated('A');
        const result = await recompute.run(f.ctx, { dryRun: true });
        expect(result).toMatchObject({ scanned: 1, changed: 1, emptied: 0, hasMore: false });
        expect(result.changes).toEqual([
            {
                partnerId: p.partnerId,
                previousCreditLimitAmount: '900.00',
                previousCreditTermDays: 90,
                creditLimitAmount: '100.00',
                creditTermDays: 10,
            },
        ]);
        expect(await figures(p.partnerId)).toEqual(INFLATED);
        expect(await logs(p.partnerId)).toHaveLength(1);
    });

    it('writes the figures without the non-credit contract, logs old and new, and a rerun is a no-op', async () => {
        const p = await inflated('A');
        expect(await recompute.run(f.ctx, { dryRun: false })).toMatchObject({ changed: 1 });
        expect(await figures(p.partnerId)).toEqual({
            creditLimitAmount: '100.00',
            creditTermDays: 10,
        });
        expect((await logs(p.partnerId))[1]).toEqual({
            operation: 'credit-init',
            reason: 'Credit figures recomputed without non-credit contracts: limit 900.00 -> 100.00, term days 90 -> 10',
        });
        expect(await recompute.run(f.ctx, { dryRun: false })).toMatchObject({
            scanned: 1,
            changed: 0,
        });
        expect(await logs(p.partnerId)).toHaveLength(2);
    });

    it('empties a partner with only non-credit contracts, and the backfill does not refill it', async () => {
        const p = await inflated('Only equipment', null);
        expect(await recompute.run(f.ctx, { dryRun: false })).toMatchObject({
            changed: 1,
            emptied: 1,
        });
        expect(await figures(p.partnerId)).toEqual(EMPTY);
        await contract(p.counterpartyId, { creditLimit: '50' });
        expect(await f.creditBackfill.run(f.ctx, false)).toMatchObject({ scanned: 0 });
        expect(await figures(p.partnerId)).toEqual(EMPTY);
    });

    it('does not raise a figure when the other contracts grew since the init', async () => {
        const p = await inflated('Grown');
        await sql(
            `UPDATE contract SET "creditLimit" = 5000 WHERE "counterpartyId" = $1 AND "debtDaysLimit" = 10`,
            [String(p.counterpartyId)],
        );
        expect(await recompute.run(f.ctx, { dryRun: false })).toMatchObject({ keptHigher: 1 });
        expect(await figures(p.partnerId)).toEqual({
            creditLimitAmount: '900.00',
            creditTermDays: 10,
        });
    });

    it('leaves partners without a non-credit contract, without an init, or after a credit change', async () => {
        const plain = await bare('Plain');
        await contract(plain.counterpartyId, { creditLimit: '10' });
        const changed = await inflated('Changed');
        await f.log.record(f.ctx, {
            operation: 'credit-change',
            reason: 'approved',
            partnerIds: [changed.partnerId],
            counterpartyIds: [],
        });
        const manual = await bare('Never initialised');
        await contract(manual.counterpartyId, { contractType: 'loan-equipment' });
        await sql(`UPDATE partner SET "creditLimitAmount" = 77 WHERE id = $1`, [manual.partnerId]);
        expect(await recompute.run(f.ctx, { dryRun: false })).toMatchObject({
            scanned: 0,
            changed: 0,
        });
        expect(await figures(changed.partnerId)).toEqual(INFLATED);
        expect((await figures(manual.partnerId)).creditLimitAmount).toBe('77.00');
    });

    it('continues after the cursor when the batch cap is hit', async () => {
        const made = [await inflated('A'), await inflated('B'), await inflated('C')];
        const first = await recompute.run(f.ctx, { dryRun: false, batchSize: 1, maxBatches: 2 });
        expect(first).toMatchObject({
            changed: 2,
            hasMore: true,
            nextAfterPartnerId: made[1].partnerId,
        });
        const second = await recompute.run(f.ctx, {
            dryRun: false,
            batchSize: 1,
            maxBatches: 2,
            afterPartnerId: first.nextAfterPartnerId!,
        });
        expect(second).toMatchObject({ changed: 1, hasMore: false });
    });

    it('is refused without the whole-company scope', async () => {
        f.state.scope = { kind: 'administrators', administratorId: 2 } as never;
        try {
            await expect(recompute.run(f.ctx, { dryRun: true })).rejects.toThrow();
        } finally {
            f.state.scope = { kind: 'all' };
        }
    });
});

describe('against a concurrent approval', () => {
    async function submitted(partnerId: number): Promise<number> {
        const row = await f.dataSource.getRepository(PartnerCreditChangeRequest).save(
            new PartnerCreditChangeRequest({
                number: `R-${partnerId}`,
                partnerId,
                status: 'submitted',
                initiatorErpId: 'erp-1',
                version: 1,
                payload: {
                    currentAmount: '900.00',
                    currentTermDays: 90,
                    requestedAmount: '1200.00',
                    requestedTermDays: 90,
                },
            } as never),
        );
        return Number(row.id);
    }

    it('the approval and the recompute serialise: whichever wins, the other sees its write', async () => {
        for (let round = 0; round < 5; round++) {
            await f.reset();
            const p = await inflated(`Race ${round}`);
            const requestId = await submitted(p.partnerId);
            const [decision] = await Promise.all([
                approvals.applyDecision(f.ctx, {
                    requestId,
                    version: 1,
                    outcome: 'approved',
                    comment: null,
                }),
                recompute.run(f.ctx, { dryRun: false }),
            ]);
            const operations = (await logs(p.partnerId)).map(row => row.operation);
            if (decision.applied) {
                expect((await figures(p.partnerId)).creditLimitAmount).toBe('1200.00');
                expect(operations).toEqual(['credit-init', 'credit-change']);
            } else {
                expect(decision).toMatchObject({ stale: true });
                expect((await figures(p.partnerId)).creditLimitAmount).toBe('100.00');
                expect(operations).toEqual(['credit-init', 'credit-init']);
            }
        }
    });

    it('an approval holding the partner lock wins: the recompute waits and writes nothing', async () => {
        const p = await inflated('Held');
        const holder = f.dataSource.createQueryRunner();
        await holder.connect();
        await holder.startTransaction();
        try {
            await holder.query('select pg_advisory_xact_lock(hashtextextended($1, 0))', [
                scopedLockKey(f.schema, partnerCreditPartnerLockKey(p.partnerId)),
            ]);
            await holder.query(`UPDATE partner SET "creditLimitAmount" = 1200 WHERE id = $1`, [
                p.partnerId,
            ]);
            await holder.query(
                `INSERT INTO partner_structure_log (uuid, operation, reason, "effectiveDate", "partnerIds", "counterpartyIds")
                 VALUES (gen_random_uuid(), 'credit-change', 'approved', now(), ARRAY[$1::int], '{}')`,
                [p.partnerId],
            );
            const run = recompute.run(f.ctx, { dryRun: false });
            await new Promise(resolve => setTimeout(resolve, 300));
            await holder.commitTransaction();
            expect(await run).toMatchObject({ changed: 0 });
        } finally {
            if (holder.isTransactionActive) await holder.rollbackTransaction();
            await holder.release();
        }
        expect((await figures(p.partnerId)).creditLimitAmount).toBe('1200.00');
    });
});
