import { beforeEach, describe, expect, it } from 'vitest';
import { SalesChannel, Territory } from '@mivend/plugin-territories';
import { createTestConnection } from 'shared';

import { CompanyCountFactService } from '../../company-count-fact.service';
import { CompanyWeightFactService } from '../../company-weight-fact.service';
import { SalesPlanLine } from '../../entities/sales-plan-line.entity';
import { SalesPlanVersion } from '../../entities/sales-plan-version.entity';
import { SalesPlan } from '../../entities/sales-plan.entity';
import { SalesPlanKpiService } from '../../sales-plan-kpi.service';
import {
    company,
    createCompanyPlan,
    ctx,
    f,
    useCompanyFixture,
    versionOf,
} from './company-plan-fixture';

// Real Postgres: the company count is the sum of the territory counts; the reader counts partners by a one-territory-per-partner map.
useCompanyFixture();

const conn = () => createTestConnection(f.dataSource);
let code: string;
let versionId: number;
let facts: Map<number, number | null>;
let sequence = 0;

const channel = async (name: string): Promise<number> =>
    Number(
        (
            await f.dataSource
                .getRepository(SalesChannel)
                .save(new SalesChannel({ name, active: true }))
        ).id,
    );
const territory = async (name: string, channelId: number, type = 'primary'): Promise<number> =>
    Number(
        (
            await f.dataSource.getRepository(Territory).save(
                new Territory({
                    name,
                    departmentErpId: 'dept-1',
                    channelId,
                    headAdministratorId: '1',
                    type: type as never,
                }),
            )
        ).id,
    );

// A territory plan of the month with its top line; `none` leaves the territory without one.
async function territoryPlan(territoryId: number, fact: number | null, status = 'approved') {
    const plan = await f.dataSource.getRepository(SalesPlan).save(
        new SalesPlan({
            number: `tp-${++sequence}`,
            periodStart: '2026-12-01',
            periodEnd: '2026-12-31',
            departmentErpId: 'dept-1',
            ownerAdministratorId: '1',
            territoryId,
        }),
    );
    const version = await f.dataSource.getRepository(SalesPlanVersion).save(
        new SalesPlanVersion({
            planId: plan.id as number,
            versionNumber: 1,
            status: status as never,
            basis: 'sales',
            snapshot: { kpis: { [code]: { unit: 'count' } }, sets: {} } as never,
            createdByAdministratorId: '1',
        }),
    );
    await f.dataSource.getRepository(SalesPlanLine).save(
        new SalesPlanLine({
            versionId: version.id as number,
            parentLineId: null,
            kind: 'department',
            subjectId: 'dept-1',
            metric: code,
            targetAmount: 1,
            proposalAmount: null,
            amount: 1,
        }),
    );
    if (status === 'approved') {
        await f.dataSource
            .getRepository(SalesPlan)
            .update(plan.id as number, { effectiveVersionId: version.id as number });
    }
    facts.set(territoryId, fact);
}

const service = (): CompanyCountFactService =>
    new CompanyCountFactService(conn(), new CompanyWeightFactService(conn(), {} as never), {
        read: async (_c: unknown, input: { plan: { territoryId: number } }) => () => ({
            fact: facts.get(input.plan.territoryId) ?? null,
            reason: 'analytics unavailable',
            outside: null,
        }),
    } as never);

beforeEach(async () => {
    await f.dataSource.query('TRUNCATE territory, sales_channel RESTART IDENTITY CASCADE');
    facts = new Map();
    code = (
        await new SalesPlanKpiService(conn()).create(ctx, {
            name: 'Active base',
            unit: 'count',
            additive: false,
            countThresholdAmount: 500,
        })
    ).code;
    versionId = await versionOf(
        await createCompanyPlan({
            basis: 'sales',
            kpiCodes: ['turnover', code],
            companyLines: [company('all-companies', 1), company('all-companies', 40, code)],
        }),
    );
});

const companyFact = async () => {
    const version = await f.dataSource
        .getRepository(SalesPlanVersion)
        .findOneByOrFail({ id: versionId });
    const plan = await f.dataSource
        .getRepository(SalesPlan)
        .findOneByOrFail({ id: version.planId });
    const read = { budget: { exceeded: false }, scope: null } as never;
    const outcome = (await service().read(ctx, { version, plan, code }, read))(1);
    return [outcome.fact, outcome.reason];
};

describe('company count of active partners', () => {
    it('stores one company figure for a count KPI like turnover', async () => {
        const line = await f.dataSource
            .getRepository(SalesPlanLine)
            .findOneByOrFail({ versionId, metric: code, kind: 'company' });
        expect([line.amount, line.targetAmount]).toEqual([40, 40]);
    });

    it('sums the territory counts over all channels; a product territory and an empty channel add nothing', async () => {
        const [retail, wholesale] = [await channel('Retail'), await channel('Wholesale')];
        await channel('Empty');
        for (const [name, ch, fact] of [
            ['R1', retail, 10],
            ['R2', retail, 5],
            ['W1', wholesale, 7],
        ] as const) {
            await territoryPlan(await territory(name, ch), fact);
        }
        await territory('P', wholesale, 'product');
        expect(await companyFact()).toEqual([22, null]);
    });

    it('counts a partner once when it moved between territories in the month', async () => {
        const [retail, wholesale] = [await channel('Retail'), await channel('Wholesale')];
        const [r1, w1] = [await territory('R1', retail), await territory('W1', wholesale)];
        const owner = new Map([
            ['p1', r1],
            ['p2', r1],
            ['p3', w1],
        ]);
        const perTerritory = (id: number) => [...owner.values()].filter(t => t === id).length;
        await territoryPlan(r1, perTerritory(r1));
        await territoryPlan(w1, perTerritory(w1));
        expect(await companyFact()).toEqual([3, null]);
        owner.set('p2', w1);
        facts.set(r1, perTerritory(r1));
        facts.set(w1, perTerritory(w1));
        expect(await companyFact()).toEqual([3, null]);
    });

    it('gives the reason when a territory has no approved plan, never a partial sum', async () => {
        const retail = await channel('Retail');
        await territoryPlan(await territory('R1', retail), 4);
        await territoryPlan(await territory('R2', retail), 3, 'draft');
        expect(await companyFact()).toEqual([null, 'territory without plan']);
    });

    it('counts a territory once when closed plans sit beside its live one', async () => {
        const r1 = await territory('R1', await channel('Retail'));
        await territoryPlan(r1, 99, 'cancelled');
        await territoryPlan(r1, 99, 'rejected');
        await territoryPlan(r1, 6);
        expect(await companyFact()).toEqual([6, null]);
    });

    it('keeps the reason of a territory whose count is unavailable', async () => {
        await territoryPlan(await territory('R1', await channel('Retail')), null);
        expect(await companyFact()).toEqual([null, 'analytics unavailable']);
    });

    it('sums two hundred territories', async () => {
        const retail = await channel('Retail');
        for (let i = 0; i < 200; i++) await territoryPlan(await territory(`R${i}`, retail), 2);
        expect(await companyFact()).toEqual([400, null]);
    });
});
