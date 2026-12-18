import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ReportingHierarchyService } from '@mivend/plugin-access-control';
import { Territory, TerritoryScopeService } from '@mivend/plugin-territories';
import { dropTestSchema } from 'shared';

import { SalesPlanPartnerAccessService } from '../../sales-plan-partner-access.service';
import { SalesPlanVersion } from '../../entities/sales-plan-version.entity';
import { SalesPlanLifecycleService } from '../../sales-plan-lifecycle.service';
import { CustomerTotalPeopleService } from '../../totals/customer-total-people.service';
import { CustomerTotalScopeService } from '../../totals/customer-total-scope.service';
import { CustomerTotalService } from '../../totals/customer-total.service';
import type { CustomerTotalDto } from '../../totals/customer-total.types';
import { partnerIdOf, setOwner } from './partner-owner-kit';
import { createCompositionFixture, type CompositionFixture } from './composition-fixture';

// Real Postgres: primary plus product territory plans of one partner, per period and caller.
let f: CompositionFixture;
let totals: CustomerTotalService;
let people: CustomerTotalPeopleService;
let product: number;
let partnerScope = { all: true, administratorIds: [] as string[] };
let caller: { kind: 'all' | 'department' | 'own'; administratorId: string };

const YEAR = { from: '2999-01-01', to: '2999-12-31', metric: 'turnover', basis: 'orders' as const };
const JANUARY = { ...YEAR, to: '2999-01-31' };
const FEBRUARY = { ...YEAR, from: '2999-02-01', to: '2999-02-28' };

beforeAll(async () => {
    f = await createCompositionFixture('sales_plan_customer_total');
    await f.dataSource.query(
        `CREATE TABLE "employee_manager" ("erpId" varchar NOT NULL, "managerErpIds" text[] NOT NULL,
            "isActive" boolean NOT NULL DEFAULT true, "isDeleted" boolean NOT NULL DEFAULT false);
         CREATE TABLE "erp_user" ("erpId" varchar NOT NULL, "fullName" varchar)`,
    );
    const access = {
        resolveTerritoryScope: async () => caller,
        getActorErpId: async () => `erp-${caller.administratorId}`,
    } as never;
    const scopes = new CustomerTotalScopeService(
        f.connection,
        new TerritoryScopeService(
            f.connection,
            access,
            {} as never,
            new ReportingHierarchyService(f.connection),
        ),
        access,
    );
    people = new CustomerTotalPeopleService(
        f.connection,
        scopes,
        new ReportingHierarchyService(f.connection),
    );
    totals = new CustomerTotalService(
        f.connection,
        scopes,
        people,
        new SalesPlanPartnerAccessService(f.connection, {
            resolve: async () => partnerScope,
        } as never),
    );
});

beforeEach(async () => {
    caller = { kind: 'all', administratorId: '1' };
    partnerScope = { all: true, administratorIds: [] };
    await f.reset();
    await f.dataSource.query(`TRUNCATE "employee_manager", "erp_user"`);
    await f.dataSource.query(
        `INSERT INTO "administrator" ("id", "firstName", "customFieldsErpid")
         SELECT n, 'person' || n, 'erp-' || n FROM generate_series(1, 9) n`,
    );
    product = Number(
        (await f.dataSource.getRepository(Territory).findOneByOrFail({ type: 'product' })).id,
    );
    // Product territory: led by 5, served by 2. Head 3 leads nobody here; 1 reports to 4.
    await f.dataSource.getRepository(Territory).update(product, { headAdministratorId: '5' });
    await f.dataSource.query(
        `INSERT INTO "territory_assignee" ("uuid", "territoryId", "administratorId", "validFrom")
         VALUES (gen_random_uuid(), $1, '2', '2026-01-01')`,
        [product],
    );
    await f.dataSource.query(
        `INSERT INTO "employee_manager" ("erpId", "managerErpIds") VALUES
            ('erp-1', '{erp-4}'), ('erp-2', '{erp-5}'), ('erp-4', '{}'), ('erp-5', '{}')`,
    );
});

afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

async function plan(
    territoryId: number,
    from: string,
    to: string,
    amount: number,
    options: { approve?: boolean; basis?: 'orders' | 'sales' } = {},
): Promise<void> {
    const { version } = await f.plans.createPlan(f.ctx, {
        periodStart: from,
        periodEnd: to,
        departmentErpId: 'dept-1',
        territoryId,
        ownerAdministratorId: '9',
        basis: options.basis ?? 'orders',
        kpiCodes: ['turnover'],
        createdByAdministratorId: '1',
    });
    const versionId = version.id as number;
    await f.dataSource.query(
        `UPDATE "sales_plan_line" SET "amount" = $1 WHERE "versionId" = $2 AND "kind" = 'partner'`,
        [amount, versionId],
    );
    if (options.approve === false) return;
    const lifecycle = new SalesPlanLifecycleService(f.connection);
    await lifecycle.submit(f.ctx, versionId, {} as never);
    const sent = await f.dataSource
        .getRepository(SalesPlanVersion)
        .findOneByOrFail({ id: versionId });
    await lifecycle.applyDecision(f.ctx, {
        versionId,
        entityVersion: sent.versionNumber,
        outcome: 'approved',
        decidedBy: 'approver',
    });
}

// A territory refuses a second plan over a covered day; plans overlapping from before that rule are moved onto it.
async function overlappingPlan(from: string, to: string, amount: number): Promise<void> {
    const apart = (day: string): string => day.replace(/^2999/, '2998');
    await plan(f.primary, apart(from), apart(to), amount);
    await f.dataSource.query(
        `UPDATE "sales_plan" SET "periodStart" = $1, "periodEnd" = $2 WHERE "periodStart" = $3`,
        [from, to, apart(from)],
    );
}

const only = async (period: typeof YEAR): Promise<CustomerTotalDto> => {
    const page = await totals.list(f.ctx, period, null, {});
    expect(page.totalItems).toBe(1);
    return page.items[0];
};

const states = (row: CustomerTotalDto): string[] =>
    row.parts.flatMap(p => p.plans.map(x => `${p.territoryType}:${x.state}:${x.amount}`));

describe('consolidated customer plan total', () => {
    it('adds the primary and the product plan of one month', async () => {
        await plan(f.primary, JANUARY.from, JANUARY.to, 800);
        await plan(product, JANUARY.from, JANUARY.to, 200);

        const row = await only(JANUARY);

        expect(row).toMatchObject({
            total: 1000,
            primaryAmount: 800,
            productAmount: 200,
            missingPrimary: false,
            missingProduct: false,
            otherTerritory: false,
            uncoveredMonths: [],
        });
        expect(states(row)).toEqual(['primary:counted:800', 'product:counted:200']);
    });

    it('sums shorter plans into the year and marks the months and the product plan that miss', async () => {
        await plan(f.primary, JANUARY.from, JANUARY.to, 100);
        await plan(f.primary, FEBRUARY.from, FEBRUARY.to, 150);

        const row = await only(YEAR);

        expect(row).toMatchObject({ total: 250, productAmount: null, missingProduct: true });
        expect(row.uncoveredMonths).toHaveLength(10);
        expect(row.uncoveredMonths[0]).toBe('2999-03');
    });

    it('never spreads a longer plan and never adds a partial overlap', async () => {
        await plan(f.primary, YEAR.from, YEAR.to, 1200);
        await plan(product, '2999-01-15', '2999-02-15', 70);

        const row = await only(JANUARY);

        expect(row).toMatchObject({ total: null, notAdded: true, missingPrimary: true });
        expect(states(row)).toEqual(['primary:longer:1200', 'product:partial:70']);
    });

    it('counts the longer plan once when plans inside the period overlap', async () => {
        await plan(f.primary, YEAR.from, YEAR.to, 1200);
        await overlappingPlan(JANUARY.from, JANUARY.to, 100);

        const row = await only(YEAR);

        expect(row.total).toBe(1200);
        expect(states(row)).toEqual(['primary:counted:1200', 'primary:overlap:100']);
    });

    it('leaves out only what overlaps a counted plan, not what overlaps a left out one', async () => {
        await plan(f.primary, '2999-01-01', '2999-03-31', 900);
        await overlappingPlan('2999-03-01', '2999-04-30', 500);
        await overlappingPlan('2999-04-01', '2999-04-30', 100);

        const row = await only(YEAR);

        expect(row.total).toBe(1000);
        expect(states(row)).toEqual([
            'primary:counted:900',
            'primary:overlap:500',
            'primary:counted:100',
        ]);
    });

    it('shows a draft without its amount and does not add another basis', async () => {
        await plan(f.primary, JANUARY.from, JANUARY.to, 800, { approve: false });
        await plan(product, JANUARY.from, JANUARY.to, 200, { basis: 'sales' });

        const row = await only(JANUARY);

        expect(row).toMatchObject({ total: null, draftOnly: true, notAdded: true });
        expect(states(row)).toEqual(['primary:draft:null', 'product:otherBasis:200']);
    });

    it('does not add a plan frozen with another KPI definition', async () => {
        await plan(f.primary, JANUARY.from, JANUARY.to, 800);
        await f.dataSource.query(`UPDATE "sales_plan_metric" SET "factSource" = 'turnover'`);

        expect(states(await only(JANUARY))).toEqual(['primary:otherDefinition:800']);
    });
});

describe('visibility and hierarchy levels', () => {
    beforeEach(async () => {
        await plan(f.primary, JANUARY.from, JANUARY.to, 800);
        await plan(product, JANUARY.from, JANUARY.to, 200);
    });

    it('hides the amount of a territory outside the team and only marks it', async () => {
        caller = { kind: 'department', administratorId: '5' };

        const row = await only(JANUARY);

        expect(row).toMatchObject({ total: 200, primaryAmount: null, otherTerritory: true });
        expect(row.parts.map(p => p.territoryType)).toEqual(['product']);
        expect(row.uncoveredMonths).toEqual([]);
        expect(JSON.stringify(row)).not.toContain('800');
        const level = await people.level(f.ctx, JANUARY, null, {});
        expect(level.node).toMatchObject({ personErpId: 'erp-5', totals: { total: 200 } });
        expect(level.children.map(c => [c.personErpId, c.totals.total])).toEqual([['erp-2', 200]]);
    });

    it('sums every level once, each customer under the primary manager', async () => {
        const top = await people.level(f.ctx, JANUARY, null, {});
        expect(top.node.totals).toMatchObject({ customers: 1, total: 1000 });
        expect(top.children.map(c => [c.personErpId, c.name, c.totals.total])).toEqual([
            ['erp-4', 'person4', 1000],
        ]);

        const under = await people.level(f.ctx, JANUARY, 'erp-1', {});
        expect(under.path.map(p => p.personErpId)).toEqual(['erp-4', 'erp-1']);
        expect(under.directCustomers).toBe(1);
        expect((await totals.list(f.ctx, JANUARY, 'erp-2', {})).totalItems).toBe(0);
        expect((await totals.list(f.ctx, JANUARY, 'erp-4', {})).totalItems).toBe(1);
        expect((await totals.list(f.ctx, JANUARY, 'erp-4', { directOnly: true })).totalItems).toBe(
            0,
        );
    });

    it('answers a person outside the team as missing and a stranger sees nothing', async () => {
        caller = { kind: 'department', administratorId: '5' };
        await expect(people.level(f.ctx, JANUARY, 'erp-1', {})).rejects.toThrow();
        await expect(totals.list(f.ctx, JANUARY, 'erp-4', {})).rejects.toThrow();

        caller = { kind: 'department', administratorId: '3' };
        expect((await totals.list(f.ctx, JANUARY, null, {})).items).toEqual([]);
        expect(await totals.forPartners(f.ctx, JANUARY, [1, 2])).toEqual([]);
    });

    it('filters, sorts and pages on the server', async () => {
        await f.addMember(2, f.ctx, '2026-02-01');
        await f.dataSource.query(
            `UPDATE partner p SET name = c."erpId" FROM partner_counterparty pc JOIN counterparty c ON c.id = pc."counterpartyId" WHERE pc."partnerId" = p.id`,
        );

        const sorted = await totals.list(f.ctx, JANUARY, null, {
            sort: { total: 'DESC' },
            take: 1,
        });
        expect(sorted.totalItems).toBe(2);
        expect(sorted.items.map(i => i.partnerName)).toEqual(['cp-1']);
        const missing = await totals.list(f.ctx, JANUARY, null, {
            filter: { missingProduct: { eq: true } },
        });
        expect(missing.items.map(i => [i.partnerName, i.total])).toEqual([['cp-2', null]]);
    });

    it('keeps the partner outside the partner scope in the list, unnamed, and counts it as hidden', async () => {
        await f.addMember(2, f.ctx, '2026-02-01');
        await f.dataSource.query(
            `UPDATE partner p SET name = c."erpId"
             FROM partner_counterparty pc JOIN counterparty c ON c.id = pc."counterpartyId" WHERE pc."partnerId" = p.id`,
        );
        await setOwner(f.dataSource, await partnerIdOf(f.dataSource, await f.partnerUuid(1)), '7');
        partnerScope = { all: false, administratorIds: ['7'] };
        const page = await totals.list(f.ctx, JANUARY, null, {});
        expect(page.totalItems).toBe(2);
        expect(page.hiddenPartners).toBe(1);
        expect(page.items.map(i => i.partnerName)).toEqual(expect.arrayContaining([null, 'cp-1']));
        expect((await totals.list(f.ctx, JANUARY, null, { search: 'cp-2' })).totalItems).toBe(0);
        partnerScope = { all: true, administratorIds: [] };
        expect((await totals.list(f.ctx, JANUARY, null, {})).hiddenPartners).toBe(0);
    });
});
