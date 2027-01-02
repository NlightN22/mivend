import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { dropTestSchema } from 'shared';

import { COUNT_PARTNER_LINE, COUNT_KPI_NEEDS_TERRITORY } from '../../count-kpi';
import { SalesPlanLine } from '../../entities/sales-plan-line.entity';
import { SalesPlanPart } from '../../entities/sales-plan-part.entity';
import { SalesPlanVersion } from '../../entities/sales-plan-version.entity';
import { SalesPlan } from '../../entities/sales-plan.entity';
import { draftOf } from '../../line-writer-helpers';
import { SalesPlanKpiService } from '../../sales-plan-kpi.service';
import type { CreatePlanInput } from '../../sales-plan.service';
import { PERIOD, createCompositionFixture, type CompositionFixture } from './composition-fixture';

// Real Postgres: a count KPI beside a money KPI, from its definition to the refused submit.
let f: CompositionFixture;
let kpis: SalesPlanKpiService;
let code: string;

beforeAll(async () => {
    f = await createCompositionFixture('sales_plan_count_kpi');
    kpis = new SalesPlanKpiService(f.connection);
});

beforeEach(async () => {
    await f.reset();
    code = (
        await kpis.create(f.ctx, {
            name: 'Active base',
            unit: 'count',
            additive: true,
            countThresholdAmount: 500,
        })
    ).code;
});

afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

const input = (territoryId: number | null): CreatePlanInput => ({
    periodStart: PERIOD.from,
    periodEnd: PERIOD.to,
    departmentErpId: 'dept-1',
    territoryId,
    ownerAdministratorId: '9',
    basis: 'orders',
    kpiCodes: ['turnover', code],
    createdByAdministratorId: '1',
});
const linesOf = (versionId: number): Promise<SalesPlanLine[]> =>
    f.dataSource.getRepository(SalesPlanLine).find({ where: { versionId }, order: { id: 'ASC' } });
const kinds = async (versionId: number, metric: string): Promise<string[]> =>
    (await linesOf(versionId)).filter(l => l.metric === metric).map(l => l.kind);
const create = async (): Promise<number> =>
    (await f.plans.createPlan(f.ctx, input(f.primary))).version.id as number;

describe('count KPI in a plan', () => {
    it('is refused outside a territory with nothing stored', async () => {
        await expect(f.plans.createPlan(f.ctx, input(null))).rejects.toMatchObject({
            extensions: { code: COUNT_KPI_NEEDS_TERRITORY },
        });
        expect(await f.dataSource.getRepository(SalesPlan).count()).toBe(0);
    });

    it('freezes its parameters and composes no partner lines, through refresh and revision', async () => {
        const versionId = await create();
        const version = await f.dataSource
            .getRepository(SalesPlanVersion)
            .findOneByOrFail({ id: versionId });
        expect(version.snapshot?.kpis[code]).toMatchObject({
            unit: 'count',
            additive: false,
            factSource: 'activeUnits',
            count: { thresholdAmount: 500 },
        });
        const chain = ['department', 'head', 'manager'];
        expect(await kinds(versionId, code)).toEqual(chain);
        expect(await kinds(versionId, 'turnover')).toEqual([...chain, 'partner']);
        await f.addMember(2);
        await f.plans.refreshComposition(f.ctx, versionId);
        expect(await kinds(versionId, code)).toEqual(chain);
        await f.dataSource
            .getRepository(SalesPlanVersion)
            .update({ id: versionId }, { status: 'returned' });
        const next = await f.plans.revise(f.ctx, version.planId, null, '1');
        expect(await kinds(next.id as number, code)).toEqual(chain);
    });

    it('refuses a partner line and keeps the lines as they were', async () => {
        const versionId = await create();
        const drafts = (await linesOf(versionId)).map(draftOf);
        const manager = drafts.find(l => l.metric === code && l.kind === 'manager')!;
        await expect(
            f.plans.saveLines(f.ctx, versionId, [
                ...drafts,
                {
                    ...manager,
                    key: 'x',
                    parentKey: manager.key,
                    kind: 'partner',
                    subjectId: await f.partnerUuid(1),
                },
            ]),
        ).rejects.toMatchObject({ extensions: { code: COUNT_PARTNER_LINE } });
        expect(await linesOf(versionId)).toHaveLength(drafts.length);
    });

    it('lets the count part go up like any other part', async () => {
        const versionId = await create();
        const partId = await f.submit(versionId);
        const part = await f.dataSource
            .getRepository(SalesPlanPart)
            .findOneByOrFail({ id: partId });
        expect(part.status).toBe('submitted');
    });

    it('keeps its unit once defined', async () => {
        await expect(
            kpis.update(f.ctx, code, {
                name: 'Active base',
                unit: 'money',
                additive: true,
                factSource: 'turnover',
            }),
        ).rejects.toThrow('does not change');
    });
});
