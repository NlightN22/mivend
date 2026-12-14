import { AllocationReserveService } from '../../allocation-reserve.service';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { dropTestSchema } from 'shared';

import { SalesPlanFrozenPartnersService } from '../../sales-plan-frozen-partners.service';
import { SalesPlanFrozenPairsService } from '../../sales-plan-frozen-pairs.service';
import { SalesPlanFrozenScopeService } from '../../sales-plan-frozen-scope.service';
import { SalesPlanLinesService } from '../../sales-plan-lines.service';
import { SalesPlanPartnerAccessService } from '../../sales-plan-partner-access.service';
import { partnerIdOf, setOwner } from './partner-owner-kit';
import { createCompositionFixture, type CompositionFixture } from './composition-fixture';

// Real Postgres: the frozen partners and (partner, product) pairs of a version, inside the caller's lines.
let f: CompositionFixture;
let versionId: number;
let scope: Record<string, unknown>;
// Administrators whose partners the caller may read by name; null for every partner.
let namable: string[] | null;
let u1: string;
let u2: string;

const everything = {
    kind: 'all',
    administratorId: '1',
    readErpIds: new Set<string>(),
    teamErpIds: new Set<string>(),
    teamAdministratorIds: [] as string[],
};
const manager = (erpId: string): Record<string, unknown> => ({
    kind: 'own',
    administratorId: '2',
    callerErpId: erpId,
    readErpIds: new Set([erpId]),
    teamErpIds: new Set<string>(),
    teamAdministratorIds: [],
});

let partners: SalesPlanFrozenPartnersService;
let pairs: SalesPlanFrozenPairsService;

beforeAll(async () => {
    f = await createCompositionFixture('sales_plan_frozen');
    await f.reset();
    await f.addMember(2);
    await f.dataSource.query(
        `INSERT INTO "product_translation" ("baseId", "name") SELECT "id", "customFieldsExternalid" || ' name' FROM "product"`,
    );
    ({ versionId } = await f.createPlan());
    [u1, u2] = [await f.partnerUuid(1), await f.partnerUuid(2)];
    await f.dataSource.query(`UPDATE "partner" SET "name" = 'partner-1' WHERE "uuid" = $1`, [u1]);
    await f.dataSource.query(`UPDATE "partner" SET "name" = 'partner-2' WHERE "uuid" = $1`, [u2]);
    await setOwner(f.dataSource, await partnerIdOf(f.dataSource, u1), 'a1');
    await setOwner(f.dataSource, await partnerIdOf(f.dataSource, u2), 'a2');
    const [head] = await f.dataSource.query(
        `SELECT "id" FROM "sales_plan_line" WHERE "versionId" = $1 AND "kind" = 'head'`,
        [versionId],
    );
    const [second] = await f.dataSource.query(
        `INSERT INTO "sales_plan_line" ("versionId", "parentLineId", "kind", "subjectId", "metric", "targetAmount", "amount")
         VALUES ($1, $2, 'manager', 'erp-2', 'turnover', 0, 0) RETURNING "id"`,
        [versionId, head.id],
    );
    await f.dataSource.query(
        `UPDATE "sales_plan_line" SET "parentLineId" = $2, "amount" = 700 WHERE "versionId" = $1 AND "subjectId" = $3`,
        [versionId, second.id, u2],
    );
    const scopes = { resolve: async () => scope } as never;
    const lines = new SalesPlanLinesService(
        f.connection,
        scopes,
        {} as never,
        {
            isVisible: async () => true,
        } as never,
        new AllocationReserveService(f.connection),
    );
    const access = new SalesPlanPartnerAccessService(f.connection, {
        resolve: async () => ({ all: namable === null, administratorIds: namable ?? [] }),
    } as never);
    const frozen = new SalesPlanFrozenScopeService(f.connection, lines, scopes, access);
    partners = new SalesPlanFrozenPartnersService(f.connection, frozen);
    pairs = new SalesPlanFrozenPairsService(f.connection, frozen);
});

afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

const idOfPartner = async (uuid: string): Promise<string> =>
    String((await f.dataSource.query('SELECT id FROM partner WHERE uuid = $1', [uuid]))[0].id);

const as = (next: Record<string, unknown>, names: string[] | null = null): void => {
    scope = next;
    namable = names;
};

describe('frozen composition of a plan version', () => {
    it('lists every member and carved-out pair to a reader of the whole plan', async () => {
        as(everything);
        const page = await partners.list(f.ctx, versionId, 'turnover', {});
        expect(page.items.map(c => [c.id, c.member, c.amount])).toEqual([
            [u1, true, 0],
            [u2, true, 700],
        ]);
        const carved = await pairs.list(f.ctx, versionId, {});
        expect(carved.territoryType).toBe('primary');
        expect(carved.items.map(p => [p.partnerUuid, p.productErpId, p.productName])).toEqual([
            [u1, 'p-bolt', 'p-bolt name'],
            [u2, 'p-bolt', 'p-bolt name'],
        ]);
        expect(carved.productTerritories.map(t => t.name)).toEqual(['product']);
    });

    it('shows a manager only the partners and pairs of the own lines', async () => {
        as(manager('erp-2'));
        const page = await partners.list(f.ctx, versionId, 'turnover', {});
        expect(page.items.map(c => c.id)).toEqual([u2]);
        expect(page.totalItems).toBe(1);
        const carved = await pairs.list(f.ctx, versionId, {});
        expect(carved.items.map(p => p.partnerUuid)).toEqual([u2]);
        expect(carved.totalItems).toBe(1);
        const probe = await pairs.list(f.ctx, versionId, {
            filter: { partnerId: { in: [await idOfPartner(u1)] } },
        });
        expect(probe.totalItems).toBe(0);
        as(manager('erp-nobody'));
        expect((await partners.list(f.ctx, versionId, 'turnover', {})).totalItems).toBe(0);
        expect((await pairs.list(f.ctx, versionId, {})).totalItems).toBe(0);
    });

    it('sums the amounts of several partner lines of one metric into one row', async () => {
        const [extra] = await f.dataSource.query(
            `INSERT INTO "sales_plan_line" ("versionId", "parentLineId", "kind", "subjectId", "metric", "targetAmount", "amount")
             SELECT "versionId", "parentLineId", "kind", "subjectId", "metric", 0, 300 FROM "sales_plan_line"
             WHERE "versionId" = $1 AND "subjectId" = $2 RETURNING "id"`,
            [versionId, u2],
        );
        try {
            as(everything);
            const page = await partners.list(f.ctx, versionId, 'turnover', {});
            expect(page.totalItems).toBe(2);
            expect(page.items[1].amount).toBe(1000);
            expect(Number(page.items[1].lineId)).toBeLessThan(Number(extra.id));
        } finally {
            await f.dataSource.query(`DELETE FROM "sales_plan_line" WHERE "id" = $1`, [extra.id]);
        }
    });

    it('filters, sorts and pages on the server', async () => {
        as(everything);
        const sorted = await partners.list(f.ctx, versionId, 'turnover', {
            sort: { amount: 'DESC' },
            take: 1,
        });
        expect([sorted.totalItems, sorted.items[0].id]).toEqual([2, u2]);
        const rich = await partners.list(f.ctx, versionId, 'turnover', {
            filter: { amount: { gt: 100 }, membership: { in: ['member'] } },
        });
        expect(rich.items.map(c => c.id)).toEqual([u2]);
        const found = await pairs.list(f.ctx, versionId, {
            search: 'bolt',
            sort: { productName: 'ASC' },
            filter: { productName: { contains: 'name' }, validFrom: { after: '2000-01-01' } },
            skip: 1,
        });
        expect([found.totalItems, found.items.length]).toEqual([2, 1]);
        const hostile = await pairs.list(f.ctx, versionId, { search: "%' OR 1=1 --" });
        expect(hostile.totalItems).toBe(0);
        await expect(
            pairs.list(f.ctx, versionId, { filter: { secret: { eq: 'x' } } }),
        ).rejects.toThrow('Unknown filter field');
    });

    it('neither shows nor matches the name or number of a partner outside the partner scope', async () => {
        as(everything, ['a1']);
        const page = await partners.list(f.ctx, versionId, 'turnover', {});
        expect(page.hiddenPartners).toBe(1);
        expect(
            page.items.map(c => [
                c.id,
                c.partnerName,
                c.partnerNumber === null,
                c.partnerId === null,
            ]),
        ).toEqual([
            [u1, 'partner-1', false, false],
            [u2, null, true, true],
        ]);
        for (const options of [
            { search: 'partner-2' },
            { filter: { partnerId: { in: [await idOfPartner(u2)] } } },
        ]) {
            expect((await partners.list(f.ctx, versionId, 'turnover', options)).totalItems).toBe(0);
            expect((await pairs.list(f.ctx, versionId, options)).totalItems).toBe(0);
        }
    });

    it('names nobody to a caller whose partner scope is empty', async () => {
        as(everything, []);
        const page = await partners.list(f.ctx, versionId, 'turnover', {});
        expect(page.items.map(c => c.partnerName)).toEqual([null, null]);
        expect(page.hiddenPartners).toBe(2);
        as(everything);
        expect((await partners.list(f.ctx, versionId, 'turnover', {})).hiddenPartners).toBe(0);
    });
});
