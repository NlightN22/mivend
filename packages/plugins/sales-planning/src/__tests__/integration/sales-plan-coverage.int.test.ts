import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { dropTestSchema } from 'shared';

import { partnerIdOf, setOwner } from './partner-owner-kit';
import { createCoverageFixture, TODAY, type CoverageFixture } from './coverage-fixture';

// Real Postgres: what is outside the approved plans of today, per territory state and caller.
let c: CoverageFixture;
let product: number;

beforeAll(async () => {
    c = await createCoverageFixture('sales_plan_coverage');
});

beforeEach(async () => {
    await c.f.reset();
    await c.f.dataSource.query(`TRUNCATE "employee_manager", "manufacturer"`);
    await c.f.dataSource.query(
        `INSERT INTO "product_translation" ("baseId", "name") SELECT "id", "customFieldsExternalid" FROM "product"`,
    );
    await c.f.dataSource.query(
        `INSERT INTO "administrator" ("id", "customFieldsErpid") SELECT n, 'erp-' || n FROM generate_series(1, 14) n`,
    );
    await c.f.setBrand(10, '2026-01-01');
    c.as({ kind: 'all', administratorId: '1' });
    product = await c.productTerritory();
});

afterAll(async () => {
    await c.f.dataSource.destroy();
    await dropTestSchema(c.f.schema);
});

// The mirror partners take the ERP id of their counterparty as the name, so a row reads like the counterparty.
const named = (): Promise<unknown> =>
    c.f.dataSource.query(
        `UPDATE partner p SET name = cp."erpId" FROM partner_counterparty pc JOIN counterparty cp ON cp.id = pc."counterpartyId" WHERE pc."partnerId" = p.id`,
    );
const customers = async (type: string): Promise<Array<[string | null, number | null]>> => {
    await named();
    return (await c.coverage.partners(c.f.ctx, type, {})).items.map(row => [
        row.partnerName,
        row.outsidePairs,
    ]);
};

const states = async (type: string): Promise<string[]> =>
    (await c.coverage.territories(c.f.ctx, type, {})).items.map(row => row.planState);

describe('coverage outside the approved plan', () => {
    it('keeps a territory without an approved plan apart from outside', async () => {
        expect(await states('primary')).toEqual(['noPlan']);
        expect(await customers('primary')).toEqual([]);
        expect(await c.coverage.summary(c.f.ctx, 'primary')).toMatchObject({
            territories: 1,
            noPlan: 1,
            cancelled: 0,
            outsidePartners: 0,
        });
    });

    it('counts a member who joined after the approval, with its product pairs', async () => {
        await c.approvePlan(c.f.primary);
        await c.approvePlan(product);
        expect(await customers('primary')).toEqual([]);
        expect(await customers('product')).toEqual([]);

        await c.f.addMember(2, c.f.ctx, TODAY);

        expect(await customers('primary')).toEqual([['cp-2', null]]);
        expect(await customers('product')).toEqual([['cp-2', 1]]);
        expect(await c.coverage.summary(c.f.ctx, 'product')).toMatchObject({
            planned: 1,
            outsidePartners: 1,
            outsidePairs: 1,
        });
    });

    it('counts a product that entered the range and lists it in the drill-down', async () => {
        await c.approvePlan(product);
        await c.f.dates.on(TODAY, () => c.f.setBrand(20, TODAY));

        await named();
        const [row] = (await c.coverage.partners(c.f.ctx, 'product', {})).items;
        expect(row).toMatchObject({ partnerName: 'cp-1', outsidePairs: 1 });
        const args = {
            territoryId: product,
            partnerId: Number(row.partnerId),
        };
        const page = await c.products.products(c.f.ctx, args);
        expect(page.items.map(p => p.code)).toEqual(['p-nut']);
        expect((await c.products.products(c.f.ctx, { ...args, search: 'bolt' })).totalItems).toBe(
            0,
        );
    });

    it('ignores a scheduled move: not yet joined, or leaving later but still planned', async () => {
        await c.approvePlan(c.f.primary);
        await c.f.addMember(2, c.f.ctx, '2999-01-01');
        await c.f.dataSource.query(
            `UPDATE "partner_territory_member" SET "validTo" = '2999-01-01' WHERE "validFrom" = '2026-01-01'`,
        );
        expect(await customers('primary')).toEqual([]);
        expect((await c.coverage.territories(c.f.ctx, 'primary', {})).items[0]).toMatchObject({
            members: 1,
            outsidePartners: 0,
        });
    });

    it('shows a cancelled plan as its own state', async () => {
        const plan = await c.approvePlan(c.f.primary);
        await c.cancelPlan(plan);
        await c.f.addMember(2, c.f.ctx, TODAY);
        expect(await states('primary')).toEqual(['cancelled']);
        expect(await customers('primary')).toEqual([]);
        expect(await c.coverage.summary(c.f.ctx, 'primary')).toMatchObject({
            cancelled: 1,
            noPlan: 0,
        });
    });

    it('lists territories with members and no effective assignee through the filter engine', async () => {
        const filter = { assignee: { eq: 'none' }, members: { gt: 0 } };
        const without = async (type: string): Promise<number> =>
            (await c.coverage.territories(c.f.ctx, type, { filter, take: 0 })).totalItems;
        expect([await without('primary'), await without('product')]).toEqual([0, 1]);
        await c.f.dataSource.query(`UPDATE "administrator" SET "deletedAt" = now() WHERE "id" = 1`);
        expect(await without('primary')).toBe(1);
        expect((await c.coverage.summary(c.f.ctx, 'primary')).withoutAssignee).toBe(1);
    });

    it('shows a head the territories of subordinates at depth two, and nobody else', async () => {
        await c.approvePlan(c.f.primary);
        await c.f.addMember(2, c.f.ctx, TODAY);
        await c.f.dataSource.query(
            `INSERT INTO "employee_manager" ("erpId", "managerErpIds") VALUES ('erp-11', '{erp-10}'), ('erp-12', '{erp-11}')`,
        );
        await c.f.dataSource.query(
            `UPDATE "territory" SET "headAdministratorId" = '12' WHERE "id" = $1`,
            [c.f.primary],
        );
        await c.f.dataSource.query(`UPDATE "territory_assignee" SET "administratorId" = '12'`);

        c.as({ kind: 'department', administratorId: '10' });
        expect(await customers('primary')).toEqual([['cp-2', null]]);
        expect((await c.coverage.summary(c.f.ctx, 'primary')).territories).toBe(1);

        c.as({ kind: 'department', administratorId: '13' });
        expect(await customers('primary')).toEqual([]);
        expect((await c.coverage.summary(c.f.ctx, 'primary')).territories).toBe(0);
    });

    it('answers a drill-down into an unseen territory as missing', async () => {
        await c.approvePlan(product);
        await c.f.addMember(2, c.f.ctx, TODAY);
        await named();
        const [row] = (await c.coverage.partners(c.f.ctx, 'product', {})).items;
        c.as({ kind: 'department', administratorId: '13' });
        await expect(
            c.products.products(c.f.ctx, {
                territoryId: product,
                partnerId: Number(row.partnerId),
            }),
        ).rejects.toThrow();
    });

    it('lists the partner of an outside row by territory scope but names it only inside the partner scope', async () => {
        await c.approvePlan(c.f.primary);
        await c.f.addMember(2, c.f.ctx, TODAY);
        await named();
        const uuid = await c.f.partnerUuid(2);
        await setOwner(c.f.dataSource, await partnerIdOf(c.f.dataSource, uuid), '7');
        c.partnerScope(false, ['8']);
        const [hidden] = (await c.coverage.partners(c.f.ctx, 'primary', {})).items;
        expect(hidden).toMatchObject({ partnerId: null, partnerName: null, partnerNumber: null });
        expect((await c.coverage.partners(c.f.ctx, 'primary', {})).hiddenPartners).toBe(1);
        expect((await c.coverage.summary(c.f.ctx, 'primary')).hiddenPartners).toBe(1);
        expect((await c.coverage.partners(c.f.ctx, 'primary', { search: 'cp-2' })).totalItems).toBe(
            0,
        );
        c.partnerScope(false, ['7']);
        const [shown] = (await c.coverage.partners(c.f.ctx, 'primary', {})).items;
        expect(shown).toMatchObject({ partnerName: 'cp-2' });
        expect(shown.partnerId).not.toBeNull();
        expect((await c.coverage.partners(c.f.ctx, 'primary', {})).hiddenPartners).toBe(0);
        c.partnerScope(true);
        expect((await c.coverage.summary(c.f.ctx, 'primary')).hiddenPartners).toBe(0);
    });

    it('pages, sorts and searches on the server and refuses unknown filters', async () => {
        await c.approvePlan(c.f.primary);
        await c.f.addMember(2, c.f.ctx, TODAY);
        await named();
        const page = await c.coverage.partners(c.f.ctx, 'primary', {
            take: 1,
            search: 'cp-',
            filter: { since: { after: '2026-01-02' }, territoryName: { contains: "prim' OR 1=1" } },
            sort: { partnerName: 'ASC' },
        });
        expect(page.totalItems).toBe(0);
        expect(
            (await c.coverage.partners(c.f.ctx, 'primary', { take: 1, search: 'cp-2' })).items,
        ).toHaveLength(1);
        await expect(
            c.coverage.partners(c.f.ctx, 'primary', { filter: { secret: { eq: '1' } } }),
        ).rejects.toThrow();
        await expect(c.coverage.summary(c.f.ctx, 'other')).rejects.toThrow();
    });
});
