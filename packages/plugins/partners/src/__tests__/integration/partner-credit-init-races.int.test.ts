import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { Logger } from '@nestjs/common';
import { Contract } from '@mivend/plugin-counterparty';
import { dropTestSchema, scopedLockKey } from 'shared';

import { unlinkLockKey } from '../../partner-link.service';
import { type CreditBackfillResult } from '../../partner-credit-backfill.service';
import { Partner } from '../../entities/partner.entity';
import { PartnerComponentService } from '../../sync/partner-component.service';
import { PartnerEnsureService } from '../../sync/partner-ensure.service';
import { creditKit } from './credit-init-kit';
import { createPartnerFixture, POPULATION_GROUP, type PartnerFixture } from './partner-fixture';

// Real Postgres: the initial credit figures against concurrent writers, retirement, rollback and the contract ceiling.
let f: PartnerFixture;
let ensure: PartnerEnsureService;
const { sql, managed, contract, figures, initLogs, bare } = creditKit(() => f);

beforeAll(async () => {
    f = await createPartnerFixture('partners_credit_races');
    const settings = {
        read: async () => ({ groupErpId: POPULATION_GROUP, intervalMinutes: 15 }),
    } as never;
    ensure = new PartnerEnsureService(
        f.connection,
        f.numbering,
        f.scopes,
        f.owners,
        f.links,
        f.log,
        settings,
        new PartnerComponentService(f.connection),
        f.credit,
    );
});
beforeEach(async () => {
    await f.reset();
});
afterEach(() => {
    vi.restoreAllMocks();
});
afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

const EMPTY = { creditLimitAmount: null, creditTermDays: null };

async function waitUntilBlocked(): Promise<void> {
    for (let i = 0; i < 200; i++) {
        const rows = await sql(
            `SELECT 1 FROM pg_stat_activity WHERE datname = current_database() AND application_name = current_setting('application_name')
               AND wait_event_type = 'Lock'`,
        );
        if (rows.length) return;
        await new Promise(resolve => setTimeout(resolve, 25));
    }
    throw new Error('the writer never started waiting on the lock');
}

// Another connection holds the partner row in an open transaction while the backfill runs, then commits.
async function backfillWhileHeld(
    statement: string,
    params: unknown[],
): Promise<CreditBackfillResult> {
    const holder = f.dataSource.createQueryRunner();
    await holder.connect();
    await holder.startTransaction();
    try {
        await holder.query(statement, params);
        const run = f.creditBackfill.run(f.ctx, false);
        await waitUntilBlocked();
        await holder.commitTransaction();
        return await run;
    } catch (error) {
        if (holder.isTransactionActive) await holder.rollbackTransaction();
        throw error;
    } finally {
        await holder.release();
    }
}

async function manyContracts(counterpartyId: number, count: number): Promise<void> {
    await f.dataSource.getRepository(Contract).save(
        Array.from(
            { length: count },
            (_, i) =>
                new Contract({
                    erpId: `many-${counterpartyId}-${i}`,
                    number: `M-${counterpartyId}-${i}`,
                    counterpartyId: String(counterpartyId),
                    organizationId: 'org',
                    priceTypeId: 'price',
                    contractKind: 'main',
                    contractType: 'supply',
                    isActive: true,
                    controlledIndividually: false,
                    creditLimit: '1',
                    debtDaysLimit: null,
                } as never),
        ),
    );
}

describe('against concurrent writers', () => {
    it('an approval-style write holding the row wins: the backfill writes nothing', async () => {
        const p = await bare('A');
        await contract(p.counterpartyId, { creditLimit: '10', debtDaysLimit: 5 }, true);
        const result = await backfillWhileHeld(
            `UPDATE partner SET "creditLimitAmount" = 500, "creditTermDays" = 7 WHERE id = $1`,
            [p.partnerId],
        );
        expect(result).toMatchObject({ partnersToSet: 0, changedMeanwhile: 1 });
        expect(await figures(p.partnerId)).toEqual({
            creditLimitAmount: '500.00',
            creditTermDays: 7,
        });
        expect(await initLogs()).toEqual([]);
    });

    it('a partner retired by a merge between the read and the batch gets nothing', async () => {
        const gone = await bare('Gone');
        const kept = await bare('Kept');
        await contract(gone.counterpartyId, { creditLimit: '10' });
        const result = await backfillWhileHeld(
            `UPDATE partner SET "retiredIntoPartnerId" = $2 WHERE id = $1`,
            [gone.partnerId, kept.partnerId],
        );
        expect(result).toMatchObject({ partnersToSet: 0, changedMeanwhile: 1 });
        expect(await figures(gone.partnerId)).toEqual(EMPTY);
        expect(await initLogs()).toEqual([]);
    });

    it('figures computed before a retirement are not written afterwards', async () => {
        const gone = await bare('Gone');
        const kept = await bare('Kept');
        await contract(gone.counterpartyId, { creditLimit: '10' });
        const computed = await f.credit.compute(f.ctx, [gone.partnerId]);
        await sql(`UPDATE partner SET "retiredIntoPartnerId" = $2 WHERE id = $1`, [
            gone.partnerId,
            kept.partnerId,
        ]);
        expect(await f.credit.write(f.ctx, computed)).toEqual([]);
        expect(await figures(gone.partnerId)).toEqual(EMPTY);
    });

    it('a partner cleared back to empty after its init is not refilled', async () => {
        const p = await bare('A');
        await contract(p.counterpartyId, { creditLimit: '10' });
        expect((await f.creditBackfill.run(f.ctx, false)).partnersToSet).toBe(1);
        await sql(
            `UPDATE partner SET "creditLimitAmount" = NULL, "creditTermDays" = NULL WHERE id = $1`,
            [p.partnerId],
        );
        expect(await f.creditBackfill.run(f.ctx, false)).toMatchObject({
            scanned: 0,
            partnersToSet: 0,
        });
        expect(await f.credit.write(f.ctx, await f.credit.compute(f.ctx, [p.partnerId]))).toEqual(
            [],
        );
        expect(await figures(p.partnerId)).toEqual(EMPTY);
        expect(await initLogs()).toHaveLength(1);
    });

    it('the same counterparty created by the sync and by hand at once initialises one partner once', async () => {
        const id = await managed('Alpha');
        await contract(id, { creditLimit: '10', debtDaysLimit: 3 }, true);
        await Promise.allSettled([
            ensure.ensurePartnerForCounterparty(f.ctx, id),
            f.write.createManual(f.ctx, {
                counterpartyId: String(id),
                responsibleAdministratorId: '1',
            }),
        ]);
        const partners = await sql<{ id: number }>('SELECT id FROM partner');
        expect(partners).toHaveLength(1);
        expect(await initLogs()).toEqual([{ partnerIds: [partners[0].id] }]);
        expect((await figures(partners[0].id)).creditLimitAmount).toBe('10.00');
    });

    it('a sync creation racing the backfill leaves every partner initialised and logged once', async () => {
        const existing = [];
        for (let i = 0; i < 4; i++) {
            const p = await bare(`P${i}`);
            await contract(p.counterpartyId, { creditLimit: '10' });
            existing.push(p.partnerId);
        }
        const fresh = await managed('Fresh');
        await contract(fresh, { creditLimit: '20' });
        await Promise.all([
            f.creditBackfill.run(f.ctx, false, 2),
            ensure.ensurePartnerForCounterparty(f.ctx, fresh),
        ]);
        const all = (await sql<{ id: number }>('SELECT id FROM partner ORDER BY id')).map(
            r => r.id,
        );
        expect(all).toHaveLength(5);
        const logged = (await initLogs()).flatMap(row => row.partnerIds).sort((a, b) => a - b);
        expect(logged).toEqual(all);
        for (const id of all) expect((await figures(id)).creditLimitAmount).not.toBeNull();
    });
});

describe('atomicity and restart', () => {
    it('a creation rolled back after the init rolls back the figures and the log row together', async () => {
        const id = await managed('Alpha');
        await contract(id, { creditLimit: '10' });
        await expect(
            f.connection.withTransaction(f.ctx, async tx => {
                const saved = await f.connection
                    .getRepository(tx, Partner)
                    .save(new Partner({ name: 'X', number: '19999999' }));
                await f.links.insertOpen(tx, Number(saved.id), id, '1');
                await f.credit.initNew(tx, Number(saved.id));
                throw new Error('creation failed');
            }),
        ).rejects.toThrow('creation failed');
        expect(await sql('SELECT 1 FROM partner')).toEqual([]);
        expect(await initLogs()).toEqual([]);
    });

    it('a failure in batch 2 keeps batch 1 and the rerun finishes without double logging', async () => {
        const made = [];
        for (let i = 0; i < 4; i++) {
            const p = await bare(`P${i}`);
            await contract(p.counterpartyId, { creditLimit: '10' });
            made.push(p.partnerId);
        }
        const write = f.credit.write.bind(f.credit);
        let calls = 0;
        vi.spyOn(f.credit, 'write').mockImplementation(async (tx, computed) => {
            calls += 1;
            if (calls === 2) throw new Error('batch 2 failed');
            return write(tx, computed);
        });
        await expect(f.creditBackfill.run(f.ctx, false, 2)).rejects.toThrow('batch 2 failed');
        expect(await initLogs()).toEqual([{ partnerIds: made.slice(0, 2) }]);
        vi.restoreAllMocks();
        const rerun = await f.creditBackfill.run(f.ctx, false, 2);
        expect(rerun).toMatchObject({ scanned: 2, partnersToSet: 2 });
        expect(await initLogs()).toEqual([
            { partnerIds: made.slice(0, 2) },
            { partnerIds: made.slice(2) },
        ]);
    });

    it('reports hasMore when the batch cap is hit and a rerun finishes', async () => {
        const made = [];
        for (let i = 0; i < 3; i++) {
            const p = await bare(`P${i}`);
            await contract(p.counterpartyId, { creditLimit: '10' });
            made.push(p.partnerId);
        }
        const first = await f.creditBackfill.run(f.ctx, false, 1, 2);
        expect(first).toMatchObject({ batches: 2, partnersToSet: 2, hasMore: true });
        const second = await f.creditBackfill.run(f.ctx, false, 1, 2);
        expect(second).toMatchObject({ partnersToSet: 1, hasMore: false });
        expect(await initLogs()).toHaveLength(3);
    });
});

describe('a batch that cannot get its lock', () => {
    it('fails on the lock timeout instead of hanging, writes nothing, and a rerun completes', async () => {
        const p = await bare('A');
        await contract(p.counterpartyId, { creditLimit: '10' });
        const holder = f.dataSource.createQueryRunner();
        await holder.connect();
        await holder.startTransaction();
        try {
            await holder.query('select pg_advisory_xact_lock(hashtextextended($1, 0))', [
                scopedLockKey(f.schema, unlinkLockKey(p.partnerId)),
            ]);
            const started = Date.now();
            const outcome = await Promise.race([
                f.creditBackfill.run(f.ctx, false, 200, 50, 300).then(
                    () => 'completed',
                    (error: Error) => error.message,
                ),
                new Promise<string>(resolve => setTimeout(() => resolve('hung'), 2000)),
            ]);
            expect(outcome).toMatch(/lock timeout/);
            expect(Date.now() - started).toBeLessThan(2000);
            expect(await figures(p.partnerId)).toEqual(EMPTY);
            expect(await initLogs()).toEqual([]);
        } finally {
            await holder.rollbackTransaction();
            await holder.release();
        }
        expect(await f.creditBackfill.run(f.ctx, false)).toMatchObject({ partnersToSet: 1 });
        expect((await figures(p.partnerId)).creditLimitAmount).toBe('10.00');
        expect(await initLogs()).toHaveLength(1);
    });
});

describe('more contracts than the ceiling', () => {
    it('creation by hand and by the sync still succeed and leave the figures empty', async () => {
        const warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
        const manual = await managed('Many manual');
        await manyContracts(manual, 101);
        const created = await f.write.createManual(f.ctx, {
            counterpartyId: String(manual),
            responsibleAdministratorId: '1',
        });
        expect(await figures(Number(created.id))).toEqual(EMPTY);
        const synced = await managed('Many sync');
        await manyContracts(synced, 101);
        const result = await ensure.ensurePartnerForCounterparty(f.ctx, synced);
        if (result.status !== 'created') throw new Error('not created');
        expect(await figures(result.partnerId)).toEqual(EMPTY);
        expect(await initLogs()).toEqual([]);
        expect(warn).toHaveBeenCalledTimes(2);
    });

    it('the backfill skips such partners, counts them as left empty and fills the rest', async () => {
        vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
        const bigOne = await bare('Big one');
        const bigTwo = await bare('Big two');
        const small = await bare('Small');
        await manyContracts(bigOne.counterpartyId, 101);
        await manyContracts(bigTwo.counterpartyId, 101);
        await contract(small.counterpartyId, { creditLimit: '10' });
        const result = await f.creditBackfill.run(f.ctx, false);
        expect(result).toMatchObject({ scanned: 3, partnersToSet: 1, leftNull: 2 });
        expect(await figures(bigOne.partnerId)).toEqual(EMPTY);
        expect(await figures(bigTwo.partnerId)).toEqual(EMPTY);
        expect((await figures(small.partnerId)).creditLimitAmount).toBe('10.00');
    });
});
