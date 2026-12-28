import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { dropTestSchema } from 'shared';

import { SalesPlanLine } from '../../entities/sales-plan-line.entity';
import { SalesPlanPart } from '../../entities/sales-plan-part.entity';
import { SalesPlanVersion } from '../../entities/sales-plan-version.entity';
import { SalesPlanKpiService } from '../../sales-plan-kpi.service';
import { PERIOD, createCompositionFixture, type CompositionFixture } from './composition-fixture';

// Real Postgres: a weight KPI is additive and composes the same lines as money, with its unit frozen.
let f: CompositionFixture;
let kpis: SalesPlanKpiService;
let code: string;

beforeAll(async () => {
    f = await createCompositionFixture('sales_plan_weight_kpi');
    kpis = new SalesPlanKpiService(f.connection);
});

beforeEach(async () => {
    await f.reset();
    code = (
        await kpis.create(f.ctx, {
            name: 'Brand kilograms',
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

const create = async (): Promise<number> =>
    (
        await f.plans.createPlan(f.ctx, {
            periodStart: PERIOD.from,
            periodEnd: PERIOD.to,
            departmentErpId: 'dept-1',
            territoryId: f.primary,
            ownerAdministratorId: '9',
            basis: 'sales',
            kpiCodes: ['turnover', code],
            createdByAdministratorId: '1',
        })
    ).version.id as number;

describe('weight KPI in a plan', () => {
    it('freezes the unit and the sold-weight source with the plan', async () => {
        const version = await f.dataSource
            .getRepository(SalesPlanVersion)
            .findOneByOrFail({ id: await create() });
        expect(version.snapshot?.kpis[code]).toMatchObject({
            unit: 'weight_kg',
            additive: true,
            factSource: 'sold-weight',
        });
    });

    it('composes the same line kinds as the money KPI', async () => {
        const versionId = await create();
        const lines = await f.dataSource
            .getRepository(SalesPlanLine)
            .find({ where: { versionId } });
        const kinds = (metric: string): string[] =>
            lines
                .filter(l => l.metric === metric)
                .map(l => l.kind)
                .sort();
        expect(kinds(code)).toEqual(kinds('turnover'));
        expect(kinds(code).length).toBeGreaterThan(0);
    });

    it('refuses to send a plan with a weight metric for approval, storing no part', async () => {
        const versionId = await create();
        await expect(f.submit(versionId)).rejects.toThrow('cannot be sent for approval yet');
        expect(await f.dataSource.getRepository(SalesPlanPart).count()).toBe(0);
    });

    it('refuses to change the unit later', async () => {
        await expect(
            kpis.update(f.ctx, code, {
                name: 'Brand kilograms',
                unit: 'money',
                additive: true,
                factSource: 'turnover',
            }),
        ).rejects.toThrow('The unit of a KPI does not change');
    });
});
