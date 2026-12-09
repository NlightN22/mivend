import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';
import { ForbiddenError } from '@vendure/core';
import { dropTestSchema, testRequestContext } from 'shared';

import { Counterparty } from '../../entities/counterparty.entity';
import { ContractExpiringListService } from '../../contract-expiring-list.service';
import { ContractRenewalExecutor } from '../../contract-renewal.executor';
import { TestContractAmendment } from './contract-table.fixture';
import { baseInput, createHarness, type Harness } from './contract-amendment.harness';

@Entity('counterparty')
class TestCounterparty {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'varchar' }) legalName!: string;
    @Column({ type: 'varchar' }) shortName!: string;
    @Column({ type: 'varchar', nullable: true }) branchId!: string | null;
}

const ctx = testRequestContext;
const BATCH = '22222222-2222-4222-8222-222222222222';
let h: Harness;
let executor: ContractRenewalExecutor;
let list: ContractExpiringListService;
let scopeKind: 'all' | 'department' = 'all';
let writableIds = new Set<number>();
const ids: Record<string, string> = {};

const amendments = (): Promise<TestContractAmendment[]> =>
    h.dataSource.getRepository(TestContractAmendment).find({ order: { id: 'ASC' } });

async function contract(
    key: string,
    counterpartyId: number,
    validTo: string,
    active = true,
): Promise<void> {
    const created = await h.edits.create(ctx, {
        ...baseInput,
        counterpartyId: String(counterpartyId),
    });
    ids[key] = String(created.id);
    await h.dataSource.query(
        `UPDATE contract SET "validFrom" = '2025-01-01', "validTo" = $1, "isActive" = $2, "counterpartyId" = $4 WHERE id = $3`,
        [validTo, active, created.id, String(counterpartyId)],
    );
}

beforeAll(async () => {
    h = await createHarness(
        'contract_renewal_bulk',
        [TestCounterparty],
        [[Counterparty, TestCounterparty]],
    );
    const accessScope = {
        resolveCounterpartyScope: async () =>
            scopeKind === 'all' ? { kind: 'all' } : { kind: 'department', branchId: 'branch-a' },
        managerClause: () => null,
        assertCounterpartyWritable: async (_c: unknown, cp: { id: number }) => {
            if (!writableIds.has(cp.id)) throw new ForbiddenError();
        },
    };
    const counterparties = {
        findOneVisible: async (_c: unknown, id: string) => ({ id: Number(id) }),
    };
    const settings = { maxTermMonths: async () => 12, expiringDays: async () => 30 };
    list = new ContractExpiringListService(h.connection, accessScope as never, settings as never);
    executor = new ContractRenewalExecutor(
        { register: () => undefined } as never,
        h.connection,
        accessScope as never,
        counterparties as never,
        h.renewal,
        list,
        settings as never,
    );
});

beforeEach(async () => {
    await h.dataSource.query(
        'TRUNCATE contract, contract_amendment, counterparty RESTART IDENTITY',
    );
    await h.dataSource.query(
        `INSERT INTO counterparty ("legalName", "shortName", "branchId")
         VALUES ('Alpha LLC', 'Alpha', 'branch-a'), ('Beta LLC', 'Beta', 'branch-b')`,
    );
    scopeKind = 'all';
    h.flags.writable = true;
    writableIds = new Set([1, 2]);
    await contract('soon', 1, '2099-01-10');
    await contract('far', 1, '2099-12-31');
    await contract('expired', 2, '2025-06-30');
    await contract('terminated', 1, '2025-06-30', false);
    await h.dataSource.query(`UPDATE contract SET "validTo" = (current_date + 5) WHERE id = $1`, [
        ids.soon,
    ]);
});

afterAll(async () => {
    await h.dataSource.destroy();
    await dropTestSchema(h.schema);
});

describe('the expiring list', () => {
    it('serves live contracts ending within the horizon or already ended, paged and filtered', async () => {
        const page = await list.list(ctx, 30, {});
        expect(page.items.map(i => i.id).sort()).toEqual([ids.soon, ids.expired].sort());
        expect(page.totalItems).toBe(2);
        expect(page.items.find(i => i.id === ids.expired)).toMatchObject({
            status: 'expired',
            counterpartyName: 'Beta',
        });
        const filtered = await list.list(ctx, 30, {
            filter: { counterpartyName: { contains: 'alp' } },
            take: 1,
        });
        expect(filtered.items.map(i => i.id)).toEqual([ids.soon]);
        await expect(list.list(ctx, -1, {})).rejects.toThrow(/withinDays/);
    });

    it('shows only counterparties inside the caller scope', async () => {
        scopeKind = 'department';
        const page = await list.list(ctx, 30, {});
        expect(page.items.map(i => i.id)).toEqual([ids.soon]);
        expect(await executor.resolveMatching(ctx, { withinDays: 30 }, 100)).toEqual([ids.soon]);
        expect([...(await executor.visibleTargets(ctx, Object.values(ids)))].sort()).toEqual(
            [ids.soon, ids.far, ids.terminated].sort(),
        );
    });

    it('resolves a matching selection by filter, ascending and capped', async () => {
        expect(await executor.resolveMatching(ctx, { withinDays: 30 }, 100)).toEqual(
            [ids.soon, ids.expired].sort((a, b) => Number(a) - Number(b)),
        );
        expect(await executor.resolveMatching(ctx, { withinDays: 30 }, 1)).toHaveLength(1);
    });
});

describe('bulk renewal', () => {
    const params = { termMonths: 12 };

    it('the dry run reports who renews and who is skipped with a reason, writing nothing', async () => {
        writableIds = new Set([1]);
        const verdicts = Object.fromEntries(
            await Promise.all(
                Object.entries(ids).map(async ([key, id]) => [
                    key,
                    (await executor.inspect(ctx, id, params)).reasonCode,
                ]),
            ),
        );
        expect(verdicts).toEqual({
            soon: null,
            far: null,
            expired: 'out_of_scope',
            terminated: 'terminated',
        });
        expect(await executor.inspect(ctx, ids.soon, { validTo: '2020-01-01' })).toMatchObject({
            reasonCode: 'not_after_current',
        });
        expect(await executor.inspect(ctx, ids.soon, { termMonths: 13 })).toMatchObject({
            reasonCode: 'over_maximum',
        });
        expect(await executor.inspect(ctx, '9999', params)).toMatchObject({
            reasonCode: 'not_found',
        });
        expect(await amendments()).toHaveLength(0);
    });

    it('the run writes one extension amendment per contract and a repeat of the batch changes nothing', async () => {
        const first = await executor.apply(ctx, ids.soon, params, null, BATCH);
        expect(first.outcome).toBe('applied');
        const again = await executor.apply(ctx, ids.soon, params, null, BATCH);
        expect(again).toMatchObject({ outcome: 'skipped', reasonCode: 'already_renewed' });
        expect(await executor.apply(ctx, ids.terminated, params, null, BATCH)).toMatchObject({
            reasonCode: 'terminated',
        });
        h.flags.writable = false;
        expect(await executor.apply(ctx, ids.expired, params, null, BATCH)).toMatchObject({
            reasonCode: 'out_of_scope',
        });
        const rows = await amendments();
        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({
            type: 'extension',
            batchUuid: BATCH,
            contractId: Number(ids.soon),
        });
    });

    it('rejects bad parameters', () => {
        expect(() => executor.validate({})).toThrow(/either/);
        expect(() => executor.validate({ termMonths: 0 })).toThrow();
        expect(() => executor.validate({ termMonths: 3, validTo: '2030-01-01' })).toThrow(/either/);
        expect(() => executor.validate({ validTo: 'soon' })).toThrow();
        expect(executor.validate({ termMonths: 6 })).toEqual({ termMonths: 6 });
    });
});
