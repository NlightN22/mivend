import { PLANNING_MODEL_ENTITIES } from '../../entities/planning-model-entities';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';
import { AutoIncrementIdStrategy } from '@vendure/core';
import { setEntityIdStrategy } from '@vendure/core/dist/entity/set-entity-id-strategy';
import {
    createTestConnection,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testRequestContext,
    testSchemaOptions,
    PRODUCT_MANUFACTURER_COLUMN,
    type ProductRuleInput,
} from 'shared';

import { SalesPlanCancellation } from '../../entities/sales-plan-cancellation.entity';
import { SalesPlanRangeDismissal } from '../../entities/sales-plan-range-dismissal.entity';
import { SalesPlan } from '../../entities/sales-plan.entity';
import { SalesPlanAllocation } from '../../entities/sales-plan-allocation.entity';
import { SalesPlanLine } from '../../entities/sales-plan-line.entity';
import { SalesPlanMetric } from '../../entities/sales-plan-metric.entity';
import { SalesPlanVersion } from '../../entities/sales-plan-version.entity';
import { SalesSliceSet } from '../../entities/sales-slice-set.entity';
import { SalesSliceSetApproval } from '../../entities/sales-slice-set-approval.entity';
import { SalesSliceSetMember } from '../../entities/sales-slice-set-member.entity';
import { SalesSliceSetRule } from '../../entities/sales-slice-set-rule.entity';
import { planFactFilters, factSegments } from '../../kpi-rules';
import { SalesPlanKpiFreezeService } from '../../sales-plan-kpi-freeze.service';
import { SalesPlanKpiService } from '../../sales-plan-kpi.service';
import { SalesPlanService } from '../../sales-plan.service';
import { SliceMemberService } from '../../slice-member.service';
import { SliceRuleService } from '../../slice-rule.service';
import { SliceSetService } from '../../slice-set.service';
import { SliceSubjectSourcesService } from '../../slice-subject-sources.service';

// Real Postgres: product rules of a slice set, the products they match and what a plan version freezes.
let dataSource: DataSource;
let sets: SliceSetService;
let rules: SliceRuleService;
let members: SliceMemberService;
let kpis: SalesPlanKpiService;
let plans: SalesPlanService;
let setId: number;
let sequence = 0;

const { schema, extra } = testSchemaOptions('sales_plan_slice_rules');
const ctx = testRequestContext;
const ENTITIES = [
    SalesPlanCancellation,
    SalesPlanRangeDismissal,
    SalesPlan,
    ...PLANNING_MODEL_ENTITIES,
    SalesPlanVersion,
    SalesPlanLine,
    SalesPlanAllocation,
    SalesPlanMetric,
    SalesSliceSet,
    SalesSliceSetApproval,
    SalesSliceSetMember,
    SalesSliceSetRule,
];
const include = (manufacturerIds: number[], validTo: string | null = null): ProductRuleInput => ({
    exclude: false,
    validTo,
    filter: { manufacturerIds },
});
const month = (offset: number): string => {
    const now = new Date();
    return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + offset, 1))
        .toISOString()
        .slice(0, 10);
};

beforeAll(async () => {
    setEntityIdStrategy(new AutoIncrementIdStrategy(), ENTITIES);
    await createTestSchema(schema);
    dataSource = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        entities: ENTITIES,
        synchronize: true,
    });
    await dataSource.initialize();
    await dataSource.query(`CREATE TABLE manufacturer (id serial, name varchar)`);
    await dataSource.query(
        `CREATE TABLE product (id serial, "deletedAt" timestamp, "${PRODUCT_MANUFACTURER_COLUMN}" int, "customFieldsExternalid" varchar)`,
    );
    await dataSource.query(
        `CREATE TABLE product_translation (id serial, "baseId" int, name varchar)`,
    );
    const connection = createTestConnection(dataSource);
    sets = new SliceSetService(connection);
    rules = new SliceRuleService(connection);
    members = new SliceMemberService(connection, new SliceSubjectSourcesService(connection));
    kpis = new SalesPlanKpiService(connection);
    const numbering = { next: async () => `001${String(++sequence).padStart(7, '0')}` };
    plans = new SalesPlanService(
        connection,
        numbering as never,
        new SalesPlanKpiFreezeService(connection),
        {} as never,
        {} as never,
    );
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

async function product(name: string, brand: number): Promise<number> {
    const [row] = await dataSource.query(
        `INSERT INTO product ("${PRODUCT_MANUFACTURER_COLUMN}", "customFieldsExternalid") VALUES ($1, $2) RETURNING id`,
        [brand, `code-${name}`],
    );
    await dataSource.query(`INSERT INTO product_translation ("baseId", name) VALUES ($1, $2)`, [
        row.id,
        name,
    ]);
    return row.id;
}

beforeEach(async () => {
    await dataSource.query(
        'TRUNCATE sales_plan, sales_plan_version, sales_plan_line, sales_plan_allocation, sales_plan_metric, sales_slice_set, sales_slice_set_member, sales_slice_set_rule, manufacturer, product, product_translation RESTART IDENTITY',
    );
    await dataSource.query(`INSERT INTO manufacturer (name) VALUES ('Alpha'), ('Beta')`);
    await product('Bolt M8', 1);
    await product('Bolt M10', 1);
    await product('Nut M8', 2);
    setId = Number((await sets.create(ctx, { name: 'Focus', dimension: 'product' })).id);
});

const names = async (inputs: Parameters<SliceRuleService['previewList']>[2]): Promise<string[]> =>
    (await rules.previewList(ctx, setId, inputs, {})).items.map(item => item.name);

describe('product rules of a slice set', () => {
    it('previews included minus excluded products, counts and pages them, and saves nothing', async () => {
        const draft = [include([1]), { exclude: true, filter: { namePart: 'm10' } }];
        expect(await names(draft)).toEqual(['Bolt M8']);
        expect((await rules.preview(ctx, setId, draft)).matchedProducts).toBe(1);
        const page = await rules.previewList(ctx, setId, [include([1, 2])], { take: 1, skip: 1 });
        expect(page.totalItems).toBe(3);
        expect(page.items.map(i => [i.name, i.brandName])).toEqual([['Bolt M8', 'Alpha']]);
        expect(await rules.list(ctx, setId, true)).toEqual([]);
    });

    it('defines from any month first, then changes only after the current month, keeping what applied', async () => {
        expect((await rules.dates(ctx, setId)).earliestStart).toBeNull();
        await rules.set(ctx, setId, [include([1])], '2026-01-01');
        expect((await rules.dates(ctx, setId)).earliestStart).toBe(month(1));
        await expect(rules.set(ctx, setId, [include([2])], month(0))).rejects.toThrow(/are kept/);
        await rules.set(ctx, setId, [include([2])]);
        const all = await rules.list(ctx, setId, true);
        expect(all.map(r => [r.filter.manufacturerIds, r.validFrom, r.validTo])).toEqual([
            [[1], '2026-01-01', month(1)],
            [[2], month(1), null],
        ]);
        expect((await rules.products(ctx, setId, {})).totalItems).toBe(3);
        expect((await sets.read(ctx, { id: setId })).activeRuleCount).toBe(1);
    });

    it('refuses mid-month days, an unconditioned rule, members on a product set and rules on a member set', async () => {
        await expect(rules.set(ctx, setId, [include([1])], '2026-01-15')).rejects.toThrow(
            /first day of a month/,
        );
        await expect(rules.set(ctx, setId, [include([1], '2027-01-15')])).rejects.toThrow(
            /first day of a month/,
        );
        await expect(rules.set(ctx, setId, [{ exclude: false, filter: {} }])).rejects.toThrow(
            /at least one condition/,
        );
        await expect(
            members.addMembers(ctx, setId, [{ subjectId: '1', validFrom: new Date('2026-01-01') }]),
        ).rejects.toThrow(/holds rules/);
        expect((await members.members(ctx, setId, { search: 'x' })).totalItems).toBe(0);
        const brand = await sets.create(ctx, { name: 'Brands', dimension: 'brand' });
        await expect(rules.set(ctx, Number(brand.id), [include([1])])).rejects.toThrow(
            /Only a product set/,
        );
    });

    it('two writers replacing the rules at once leave one set of open rules', async () => {
        await rules.set(ctx, setId, [include([1])], '2026-01-01');
        await Promise.all([
            rules.set(ctx, setId, [include([1])]),
            rules.set(ctx, setId, [include([2])]),
        ]);
        const open = (await rules.list(ctx, setId, false)).filter(r => r.validTo === null);
        expect(open).toHaveLength(1);
    });
});

describe('many saves of one set', { timeout: 180_000 }, () => {
    const fifty = (shift: number): ProductRuleInput[] =>
        Array.from({ length: 50 }, (_, i) => include([i + 1 + shift]));

    it('inserts nothing when the rules are saved unchanged', async () => {
        await rules.set(ctx, setId, fifty(0), '2026-01-01');
        for (let save = 0; save < 45; save += 1) await rules.set(ctx, setId, fifty(0));
        expect(await rules.list(ctx, setId, true)).toHaveLength(50);
    });

    it('stays readable and editable after more changed saves than one read may load', async () => {
        await rules.set(ctx, setId, fifty(0), '2026-01-01');
        for (let save = 1; save <= 45; save += 1) await rules.set(ctx, setId, fifty(save * 100));
        const [{ total }] = await dataSource.query(
            'SELECT count(*)::int AS total FROM sales_slice_set_rule',
        );
        expect(total).toBeGreaterThan(2_000);
        expect(await rules.list(ctx, setId, false)).toHaveLength(100);
        expect(await rules.list(ctx, setId, true)).toHaveLength(100);
        expect((await rules.preview(ctx, setId, [include([1])])).matchedProducts).toBe(2);
        await rules.set(ctx, setId, [include([1])]);
        expect((await rules.products(ctx, setId, {})).totalItems).toBe(3);
    });
});

describe('a save that changes nothing', () => {
    it('keeps an approved set approved, and a real change returns it to draft', async () => {
        const own = Number((await sets.create(ctx, { name: 'No-op', dimension: 'product' })).id);
        await rules.set(ctx, own, [include([1])]);
        await dataSource.query(`UPDATE sales_slice_set SET status = 'approved' WHERE id = $1`, [
            own,
        ]);
        await rules.set(ctx, own, [include([1])]);
        expect(await sets.read(ctx, { id: String(own) })).toMatchObject({ status: 'approved' });
        await rules.set(ctx, own, [include([2])]);
        expect(await sets.read(ctx, { id: String(own) })).toMatchObject({ status: 'draft' });
    });
});

describe('freezing product rules into a plan', () => {
    async function productKpi(): Promise<string> {
        await dataSource.query(`UPDATE sales_slice_set SET status = 'approved'`);
        const set = await sets.read(ctx, { id: setId });
        const kpi = await kpis.create(ctx, {
            name: 'Focus products',
            additive: true,
            factSource: 'turnover',
            filters: [{ setCode: set.code }],
        });
        expect(kpi.factAvailable).toBe(true);
        return kpi.code;
    }
    // A set edited after its approval is a draft again, so each plan starts from an approved set.
    const plan = async (
        code: string,
        from: string,
        to: string,
    ): ReturnType<SalesPlanService['createPlan']> => {
        await dataSource.query(`UPDATE sales_slice_set SET status = 'approved'`);
        return plans.createPlan(ctx, {
            periodStart: from,
            periodEnd: to,
            departmentErpId: 'dept-1',
            ownerAdministratorId: '7',
            basis: 'orders',
            kpiCodes: [code],
            createdByAdministratorId: '7',
        });
    };

    it('stores the rules valid in the period, not product ids, and a later change leaves them alone', async () => {
        await rules.set(ctx, setId, [include([1], '2026-03-01'), include([2])], '2026-01-01');
        const code = await productKpi();
        const { version } = await plan(code, '2026-06-01', '2026-06-30');
        const [frozen] = Object.values(version.snapshot?.sets ?? {});
        expect(frozen.runs).toEqual([]);
        expect(frozen.rules?.map(r => r.filter)).toEqual([{ manufacturerIds: [2] }]);
        await rules.set(ctx, setId, [include([1])]);
        const stored = await dataSource
            .getRepository(SalesPlanVersion)
            .findOneByOrFail({ id: version.id });
        expect(stored.snapshot?.sets).toEqual(version.snapshot?.sets);
        const kpi = stored.snapshot!.kpis[code];
        const [segment] = factSegments(kpi, stored.snapshot!.sets, '2026-06-01', '2026-06-30');
        expect(planFactFilters(kpi, stored.snapshot!.sets, 'orders', segment)).toMatchObject({
            ok: true,
            plan: { lineMode: true, productRules: [{ filter: { manufacturerIds: [2] } }] },
        });
    });

    it('says the set is empty when no rule applies in the period', async () => {
        await rules.set(ctx, setId, [include([1])], '2027-01-01');
        const code = await productKpi();
        const { version } = await plan(code, '2026-06-01', '2026-06-30');
        const snapshot = version.snapshot!;
        const [segment] = factSegments(
            snapshot.kpis[code],
            snapshot.sets,
            '2026-06-01',
            '2026-06-30',
        );
        expect(planFactFilters(snapshot.kpis[code], snapshot.sets, 'orders', segment)).toEqual({
            ok: false,
            reason: 'empty slice set',
        });
    });
});
