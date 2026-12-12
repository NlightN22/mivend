import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ForbiddenError } from '@vendure/core';
import { Contract } from '@mivend/plugin-counterparty';
import { dropTestSchema } from 'shared';

import { PartnerComponentService } from '../../sync/partner-component.service';
import { PartnerEnsureService } from '../../sync/partner-ensure.service';
import { createPartnerFixture, POPULATION_GROUP, type PartnerFixture } from './partner-fixture';

// Real Postgres: the initial credit figures at creation and the bounded backfill of partners that have none.
let f: PartnerFixture;
let ensure: PartnerEnsureService;
let contractSeq = 0;

beforeAll(async () => {
    f = await createPartnerFixture('partners_credit_init');
    const settings = {
        read: async () => ({ groupErpId: POPULATION_GROUP, intervalMinutes: 15 }),
    } as never;
    ensure = new PartnerEnsureService(
        f.connection,
        f.numbering,
        f.scopes,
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
afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

const sql = <T = Record<string, unknown>>(text: string, params: unknown[] = []): Promise<T[]> =>
    f.dataSource.query(text, params);
const managed = async (name: string): Promise<number> => {
    const id = await f.counterparty(name);
    await sql(`UPDATE counterparty SET "assignedManagerId" = '1' WHERE id = $1`, [id]);
    return id;
};
const contract = async (
    counterpartyId: number,
    over: Partial<Contract> = {},
    main = false,
): Promise<void> => {
    contractSeq += 1;
    const saved = await f.dataSource.getRepository(Contract).save(
        new Contract({
            erpId: `contract-${contractSeq}`,
            number: `N-${contractSeq}`,
            counterpartyId: String(counterpartyId),
            organizationId: 'org',
            priceTypeId: 'price',
            contractKind: 'main',
            contractType: 'supply',
            isActive: true,
            controlledIndividually: false,
            creditLimit: '100',
            debtDaysLimit: null,
            ...over,
        } as never),
    );
    if (main)
        await sql('UPDATE counterparty SET "mainContractId" = $2 WHERE id = $1', [
            counterpartyId,
            saved.erpId,
        ]);
};
const figures = async (
    partnerId: number,
): Promise<{ creditLimitAmount: string | null; creditTermDays: number | null }> =>
    (
        await sql<{ creditLimitAmount: string | null; creditTermDays: number | null }>(
            'SELECT "creditLimitAmount", "creditTermDays" FROM partner WHERE id = $1',
            [partnerId],
        )
    )[0];
const initLogs = (): Promise<Array<{ partnerIds: number[] }>> =>
    sql(
        `SELECT "partnerIds" FROM partner_structure_log WHERE operation = 'credit-init' ORDER BY id`,
    );
const bare = async (name: string): Promise<{ counterpartyId: number; partnerId: number }> => {
    const counterpartyId = await managed(name);
    const created = await f.write.createManual(f.ctx, {
        counterpartyId: String(counterpartyId),
        responsibleAdministratorId: '1',
    });
    return { counterpartyId, partnerId: Number(created.id) };
};

describe('initial figures at creation', () => {
    it('the sync sets the limit sum and the largest main term inside the creation', async () => {
        const id = await managed('Alpha');
        const other = await managed('Alpha two');
        await sql(
            `UPDATE counterparty SET inn = (SELECT inn FROM counterparty WHERE id = $1) WHERE id = $2`,
            [id, other],
        );
        await contract(id, { creditLimit: '100.10', debtDaysLimit: 10 }, true);
        await contract(id, { creditLimit: '50.20', debtDaysLimit: 99 });
        await contract(id, { creditLimit: '900', isActive: false });
        await contract(other, { creditLimit: '5', debtDaysLimit: 30 }, true);
        const result = await ensure.ensurePartnerForCounterparty(f.ctx, id);
        if (result.status !== 'created') throw new Error('not created');
        expect(await figures(result.partnerId)).toEqual({
            creditLimitAmount: '155.30',
            creditTermDays: 30,
        });
        expect(await initLogs()).toEqual([{ partnerIds: [result.partnerId] }]);
    });

    it('leaves both figures null when no contract limit is computable', async () => {
        const id = await managed('Beta');
        await contract(id, { creditLimit: null });
        await contract(id, { creditLimit: 'n/a' });
        const result = await ensure.ensurePartnerForCounterparty(f.ctx, id);
        if (result.status !== 'created') throw new Error('not created');
        expect(await figures(result.partnerId)).toEqual({
            creditLimitAmount: null,
            creditTermDays: null,
        });
        expect(await initLogs()).toEqual([]);
    });

    it('manual creation starts with the computed figures', async () => {
        const id = await managed('Gamma');
        await contract(id, { creditLimit: '70', debtDaysLimit: 14 }, true);
        const created = await f.write.createManual(f.ctx, {
            counterpartyId: String(id),
            responsibleAdministratorId: '1',
        });
        expect(await figures(Number(created.id))).toEqual({
            creditLimitAmount: '70.00',
            creditTermDays: 14,
        });
    });

    it('sets the limit alone when no term is computable', async () => {
        const id = await managed('Delta');
        await contract(id, { creditLimit: '12.5' });
        const created = await f.write.createManual(f.ctx, {
            counterpartyId: String(id),
            responsibleAdministratorId: '1',
        });
        expect(await figures(Number(created.id))).toEqual({
            creditLimitAmount: '12.50',
            creditTermDays: null,
        });
    });
});

describe('backfill', () => {
    it('a dry run counts and samples without writing', async () => {
        const withLimit = await bare('A');
        const empty = await bare('B');
        await contract(withLimit.counterpartyId, { creditLimit: '40', debtDaysLimit: 5 }, true);
        const result = await f.creditBackfill.run(f.ctx, true);
        expect(result).toMatchObject({
            dryRun: true,
            scanned: 2,
            partnersToSet: 1,
            leftNull: 1,
            hasMore: false,
        });
        expect(result.sample).toEqual([
            { partnerId: withLimit.partnerId, creditLimitAmount: '40.00', creditTermDays: 5 },
        ]);
        expect((await figures(withLimit.partnerId)).creditLimitAmount).toBeNull();
        expect(await figures(empty.partnerId)).toEqual({
            creditLimitAmount: null,
            creditTermDays: null,
        });
        expect(await initLogs()).toEqual([]);
    });

    it('a real run fills only empty partners, logs one row per batch and is idempotent', async () => {
        const a = await bare('A');
        const b = await bare('B');
        const c = await bare('C');
        const set = await bare('Set by approval');
        for (const p of [a, b, c, set]) await contract(p.counterpartyId, { creditLimit: '10' });
        await sql(
            `UPDATE partner SET "creditLimitAmount" = 777, "creditTermDays" = 3 WHERE id = $1`,
            [set.partnerId],
        );
        const first = await f.creditBackfill.run(f.ctx, false, 2);
        expect(first).toMatchObject({ partnersToSet: 3, batches: 2, changedMeanwhile: 0 });
        expect((await figures(a.partnerId)).creditLimitAmount).toBe('10.00');
        expect(await figures(set.partnerId)).toEqual({
            creditLimitAmount: '777.00',
            creditTermDays: 3,
        });
        expect(await initLogs()).toEqual([
            { partnerIds: [a.partnerId, b.partnerId] },
            { partnerIds: [c.partnerId] },
        ]);
        const second = await f.creditBackfill.run(f.ctx, false);
        expect(second).toMatchObject({ scanned: 0, partnersToSet: 0 });
        expect(await initLogs()).toHaveLength(2);
    });

    it('never overwrites figures set after they were computed', async () => {
        const p = await bare('A');
        await contract(p.counterpartyId, { creditLimit: '10' });
        const computed = await f.credit.compute(f.ctx, [p.partnerId]);
        await sql(`UPDATE partner SET "creditTermDays" = 9 WHERE id = $1`, [p.partnerId]);
        expect(await f.credit.write(f.ctx, computed)).toEqual([]);
        expect(await figures(p.partnerId)).toEqual({ creditLimitAmount: null, creditTermDays: 9 });
        expect(await initLogs()).toEqual([]);
    });

    it('concurrent runs write every partner once and log it once', async () => {
        const made = [];
        for (let i = 0; i < 6; i++) {
            const p = await bare(`P${i}`);
            await contract(p.counterpartyId, { creditLimit: '10' });
            made.push(p.partnerId);
        }
        const [one, two] = await Promise.all([
            f.creditBackfill.run(f.ctx, false, 2),
            f.creditBackfill.run(f.ctx, false, 2),
        ]);
        expect(one.partnersToSet + two.partnersToSet).toBe(6);
        const logged = (await initLogs()).flatMap(row => row.partnerIds).sort((x, y) => x - y);
        expect(logged).toEqual(made);
        for (const id of made) expect((await figures(id)).creditLimitAmount).toBe('10.00');
    });

    it('needs the whole-company scope', async () => {
        f.state.scope = { kind: 'own', administratorId: 1 };
        await expect(f.creditBackfill.run(f.ctx, true)).rejects.toBeInstanceOf(ForbiddenError);
    });
});
