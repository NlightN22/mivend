import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Territory } from '@mivend/plugin-territories';
import { dropTestSchema } from 'shared';

import { CompanyWeightFactService } from '../../company-weight-fact.service';
import { SalesPlanVersion } from '../../entities/sales-plan-version.entity';
import { SalesPlan } from '../../entities/sales-plan.entity';
import { PartnerLinksService } from '../../partner-links.service';
import { SalesPlanKpiService } from '../../sales-plan-kpi.service';
import { WeightFactService } from '../../weight-fact.service';
import { PERIOD, createCompositionFixture, type CompositionFixture } from './composition-fixture';

// Real Postgres: the company weight fact is the sum of the approved territory plans of the month, facts from a fake analytics source.
let f: CompositionFixture;
let code: string;
let service: CompanyWeightFactService;
let kilograms: Map<string, string>;

beforeAll(async () => {
    f = await createCompositionFixture('company_weight_fact');
    const reader = {
        read: async (_ctx: unknown, subjects: Array<{ key: string }>) =>
            new Map(
                subjects.map(s => [
                    s.key,
                    [
                        {
                            weightKg: kilograms.get(s.key.split('|')[0]) ?? '0',
                            leftOut: { lines: 0 },
                        },
                    ],
                ]),
            ),
    };
    const slices = {
        resolveGroups: async () => ({
            state: 'OK',
            productCategoryIds: [],
            customerGroupIds: [],
            empty: false,
        }),
    };
    const weights = new WeightFactService(
        slices as never,
        reader as never,
        f.rows,
        new PartnerLinksService(f.connection),
    );
    service = new CompanyWeightFactService(f.connection, weights);
});

beforeEach(async () => {
    await f.reset();
    await f.dataSource.query('DELETE FROM "territory_counterparty_product"');
    kilograms = new Map();
    code = (
        await new SalesPlanKpiService(f.connection).create(f.ctx, {
            name: 'Kilograms',
            unit: 'weight_kg',
            additive: true,
            factSource: 'sold-weight',
        })
    ).code;
});

afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

// A territory plan of the month (its member is the partner line); approved unless told otherwise.
async function territoryPlan(
    territoryId: number,
    customer: 1 | 2,
    approve = true,
): Promise<number> {
    const { plan, version } = await f.plans.createPlan(f.ctx, {
        periodStart: PERIOD.from,
        periodEnd: PERIOD.to,
        departmentErpId: 'dept-1',
        territoryId,
        ownerAdministratorId: '9',
        basis: 'sales',
        kpiCodes: [code],
        createdByAdministratorId: '1',
    });
    const versionId = version.id as number;
    const partner = await f.partnerUuid(customer);
    kilograms.set(partner, customer === 1 ? '10.500' : '4.250');
    if (approve) {
        await f.dataSource
            .getRepository(SalesPlanVersion)
            .update(versionId, { status: 'approved' });
        await f.dataSource
            .getRepository(SalesPlan)
            .update(plan.id as number, { effectiveVersionId: versionId });
    }
    return plan.id as number;
}

async function secondTerritory(): Promise<number> {
    const saved = await f.dataSource.getRepository(Territory).save(
        new Territory({
            name: 'second',
            departmentErpId: 'dept-1',
            channelId: f.channel,
            headAdministratorId: '1',
            type: 'primary',
        }),
    );
    await f.dataSource.query(
        `INSERT INTO "territory_assignee" ("uuid", "territoryId", "administratorId", "validFrom") VALUES (gen_random_uuid(), $1, '1', '2026-01-01')`,
        [saved.id],
    );
    const [{ id }] = await f.dataSource.query(
        `SELECT id FROM "counterparty" WHERE "erpId" = 'cp-2'`,
    );
    await f.dates.on('2026-01-01', () => f.members.add(f.ctx, Number(saved.id), [Number(id)]));
    return Number(saved.id);
}

const company = async (): Promise<ReturnType<CompanyWeightFactService['read']>> => {
    const version = {
        basis: 'sales',
        snapshot: { kpis: { [code]: { unit: 'weight_kg' } }, sets: {} },
    };
    const plan = { periodStart: PERIOD.from, periodEnd: PERIOD.to };
    return service.read(
        f.ctx,
        { version: version as never, plan: plan as never, code, lines: [] },
        { calls: 0 },
    );
};

describe('company weight fact over territory plans', () => {
    it('adds the facts of the territories of the month in grams', async () => {
        await territoryPlan(f.primary, 1);
        await territoryPlan(await secondTerritory(), 2);
        expect((await company())(1)).toMatchObject({ fact: 14750, reason: null });
    });

    it('gives a reason, not a zero, for a territory without an approved plan', async () => {
        await territoryPlan(f.primary, 1);
        await territoryPlan(await secondTerritory(), 2, false);
        expect((await company())(1)).toMatchObject({
            fact: null,
            reason: 'territory without plan',
        });
    });

    it('leaves the product territory out, its partners belong to a primary territory', async () => {
        await territoryPlan(f.primary, 1);
        expect((await company())(1)).toMatchObject({ fact: 10500, reason: null });
    });

    it('counts a territory once when closed plans of the month sit beside its live one', async () => {
        for (const status of ['cancelled', 'rejected']) {
            const closed = await territoryPlan(f.primary, 1, false);
            await f.dataSource
                .getRepository(SalesPlanVersion)
                .update({ planId: closed }, { status: status as never });
        }
        await territoryPlan(f.primary, 1);
        expect((await company())(1)).toMatchObject({ fact: 10500, reason: null });
    });
});
