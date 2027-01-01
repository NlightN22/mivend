import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Column, Entity, PrimaryGeneratedColumn, type SelectQueryBuilder } from 'typeorm';
import { dropTestSchema, testRequestContext, type ListFilter, type ListSort } from 'shared';

import { applyRegisterSort } from '../../contract-register-query';
import { ContractRegisterService } from '../../contract-register.service';
import { Counterparty } from '../../entities/counterparty.entity';
import { baseInput, createHarness, type Harness } from './contract-amendment.harness';

@Entity('counterparty')
class TestCounterparty {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'varchar' }) legalName!: string;
    @Column({ type: 'varchar' }) shortName!: string;
    @Column({ type: 'varchar', nullable: true }) branchId!: string | null;
    @Column({ type: 'varchar', nullable: true }) managerErpId!: string | null;
}

@Entity('contract_file')
class TestContractFile {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'uuid', default: () => 'gen_random_uuid()' }) uuid!: string;
    @Column({ type: 'int' }) contractId!: number;
    @Column({ type: 'varchar' }) kind!: string;
    @Column({ type: 'timestamptz', nullable: true }) confirmedAt!: Date | null;
}

@Entity('settlement_balance')
class TestSettlementBalance {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'varchar', nullable: true }) contractId!: string | null;
    @Column({ type: 'varchar', nullable: true }) contractErpId!: string | null;
    @Column({ type: 'numeric' }) closingBalance!: number;
    @Column({ type: 'boolean', default: false }) isDeleted!: boolean;
}

@Entity('erp_user')
class TestErpUser {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'varchar' }) erpId!: string;
    @Column({ type: 'varchar' }) fullName!: string;
}

const ctx = testRequestContext;
let h: Harness;
let register: ContractRegisterService;
let scopeKind: 'all' | 'department' = 'all';
const ids: Record<string, string> = {};

async function contract(
    key: string,
    counterpartyId: number,
    set: string,
    params: unknown[] = [],
): Promise<void> {
    const created = await h.edits.create(ctx, {
        ...baseInput,
        counterpartyId: String(counterpartyId),
    });
    ids[key] = String(created.id);
    await h.dataSource.query(
        `UPDATE contract SET "counterpartyId" = $1, ${set} WHERE id = $${params.length + 2}`,
        [String(counterpartyId), ...params, created.id],
    );
}

const keys = async (filter?: ListFilter, sort?: ListSort): Promise<string[]> => {
    const page = await register.list(ctx, { filter, sort, take: 50 });
    const byId = new Map(Object.entries(ids).map(([k, v]) => [v, k]));
    return page.items.map(i => byId.get(i.id) as string);
};

beforeAll(async () => {
    h = await createHarness(
        'contract_register',
        [TestCounterparty, TestContractFile, TestSettlementBalance, TestErpUser],
        [[Counterparty, TestCounterparty]],
    );
    const accessScope = {
        resolveCounterpartyScope: async () =>
            scopeKind === 'all' ? { kind: 'all' } : { kind: 'department', branchId: 'branch-a' },
        managerClause: () => null,
    };
    const settings = { expiringDays: async () => 30 };
    register = new ContractRegisterService(h.connection, accessScope as never, settings as never);
});

beforeEach(async () => {
    await h.dataSource.query(
        'TRUNCATE contract, contract_amendment, counterparty, contract_file, settlement_balance, erp_user RESTART IDENTITY',
    );
    await h.dataSource.query(
        `INSERT INTO counterparty ("legalName", "shortName", "branchId", "managerErpId")
         VALUES ('Alpha LLC', 'Alpha', 'branch-a', 'm-1'), ('Beta LLC', 'Beta', 'branch-b', 'm-2')`,
    );
    await h.dataSource.query(
        `INSERT INTO erp_user ("erpId", "fullName") VALUES ('m-1', 'Ivan Manager')`,
    );
    scopeKind = 'all';
    await contract(
        'scanned',
        1,
        `"validFrom" = '2026-01-01', "validTo" = '2026-12-31', "creditLimit" = '1000', "organizationId" = 'org-1'`,
    );
    await contract(
        'unscanned',
        1,
        `"validFrom" = '2026-03-01', "validTo" = NULL, "creditLimit" = '5000', "organizationId" = 'org-2'`,
    );
    await contract(
        'beta',
        2,
        `"validFrom" = '2025-01-01', "validTo" = '2025-06-30', "isActive" = false, "organizationId" = 'org-1'`,
    );
    await h.dataSource.query(
        `INSERT INTO contract_file ("contractId", kind, "confirmedAt") VALUES ($1, 'scan', now()), ($2, 'other', NULL)`,
        [ids.scanned, ids.unscanned],
    );
    await h.dataSource.query(
        `INSERT INTO settlement_balance ("contractId", "contractErpId", "closingBalance") VALUES ($1, 'x', 250.5), ($1, 'y', 100)`,
        [ids.unscanned],
    );
});

afterAll(async () => {
    await h.dataSource.destroy();
    await dropTestSchema(h.schema);
});

describe('the contracts register', () => {
    it('lists every contract of the visible counterparties, whatever its status', async () => {
        expect((await keys()).sort()).toEqual(['beta', 'scanned', 'unscanned']);
        const page = await register.list(ctx, {});
        const row = (k: string) => page.items.find(i => i.id === ids[k])!;
        expect(row('scanned')).toMatchObject({
            scanPresent: true,
            scanConfirmed: true,
            scanDownloadUrl: expect.stringMatching(/^\/contract-file\/[0-9a-f-]{36}$/),
            debt: '0',
            counterpartyName: 'Alpha',
        });
        expect(row('unscanned')).toMatchObject({
            scanPresent: false,
            scanDownloadUrl: null,
            scanConfirmed: false,
            debt: '350.5',
            validTo: null,
            status: 'unknown-term',
        });
        expect(row('beta')).toMatchObject({ status: 'terminated' });
    });

    it('shows only counterparties inside the caller scope and counts match the list', async () => {
        scopeKind = 'department';
        const page = await register.list(ctx, {});
        expect(page.items.map(i => i.id).sort()).toEqual([ids.scanned, ids.unscanned].sort());
        expect(page.totalItems).toBe(2);
    });

    it('filters by term, scan, limits, debt, organization, counterparty and manager name', async () => {
        expect(await keys({ noTerm: { eq: true } })).toEqual(['unscanned']);
        expect(await keys({ scanPresent: { eq: false } })).toEqual(
            expect.arrayContaining(['unscanned', 'beta']),
        );
        expect(await keys({ scanConfirmed: { eq: true } })).toEqual(['scanned']);
        expect(await keys({ validTo: { before: '2026-01-01' } })).toEqual(['beta']);
        expect(await keys({ creditLimit: { gte: 2000 } })).toEqual(['unscanned']);
        expect(await keys({ debt: { gt: 300 } })).toEqual(['unscanned']);
        expect((await keys({ organizationId: { in: ['org-1'] } })).sort()).toEqual([
            'beta',
            'scanned',
        ]);
        expect(await keys({ counterpartyName: { contains: 'bet' } })).toEqual(['beta']);
        expect((await keys({ managerErpId: { contains: 'ivan' } })).sort()).toEqual([
            'scanned',
            'unscanned',
        ]);
        expect(await keys({ isActive: { eq: false } })).toEqual(['beta']);
    });

    it('sorts with missing values last, pages, and refuses a field or operator outside the whitelist', async () => {
        expect(await keys(undefined, { validTo: 'ASC' })).toEqual(['beta', 'scanned', 'unscanned']);
        const page = await register.list(ctx, { take: 1, skip: 1, sort: { validTo: 'ASC' } });
        expect(page.items).toHaveLength(1);
        expect(page.totalItems).toBe(3);
        await expect(register.list(ctx, { sort: { name: 'ASC' } })).rejects.toThrow(/Cannot sort/);
        await expect(register.list(ctx, { filter: { secret: { eq: 'x' } } })).rejects.toThrow();
        await expect(register.list(ctx, { filter: { number: { gt: '1' } } })).rejects.toThrow();
        await expect(
            register.list(ctx, { filter: { number: { contains: "'; DROP TABLE contract; --" } } }),
        ).resolves.toMatchObject({ totalItems: 0 });
        expect((await keys()).length).toBe(3);
    });
});

describe('the register stays one plan over the whole set (no per-contract subquery)', () => {
    // A correlated lookup per contract costs about contracts x ledger rows; one hash join stays near their sum.
    const COST_CEILING = 5000;

    async function planCost(sort: ListSort): Promise<number> {
        const qb = await (
            register as unknown as {
                baseQuery: (c: typeof ctx) => Promise<SelectQueryBuilder<never>>;
            }
        ).baseQuery(ctx);
        applyRegisterSort(qb as never, sort);
        const [sql, params] = qb.limit(50).getQueryAndParameters();
        const [row] = await h.dataSource.query(`EXPLAIN (FORMAT JSON) ${sql}`, params);
        return row['QUERY PLAN'][0].Plan['Total Cost'] as number;
    }

    beforeAll(async () => {
        await h.dataSource
            .query(`INSERT INTO counterparty ("legalName", "shortName", "branchId", "managerErpId")
            SELECT 'Legal ' || g, 'Short ' || g, 'branch-a', 'm-1' FROM generate_series(1, 1500) g`);
        await h.dataSource
            .query(`INSERT INTO contract (number, version, "counterpartyId", "organizationId", "priceTypeId", "contractKind", "contractType", "erpId")
            SELECT 'N' || g, 0, ((g % 1500) + 1)::text, 'org-1', 'pt-1', 'k', 't', 'erp-' || g FROM generate_series(1, 4000) g`);
        await h.dataSource
            .query(`INSERT INTO settlement_balance ("contractId", "contractErpId", "closingBalance")
            SELECT (g + 5)::text, 'erp-' || g, g FROM generate_series(1, 3000) g`);
        await h.dataSource.query(
            'ANALYZE contract; ANALYZE counterparty; ANALYZE settlement_balance',
        );
    });

    it.each([
        ['debt', { debt: 'DESC' } as ListSort],
        ['counterparty name', { counterpartyName: 'ASC' } as ListSort],
    ])('plans a sort by %s without a per-row lookup', async (_name, sort) => {
        expect(await planCost(sort)).toBeLessThan(COST_CEILING);
    });
});
