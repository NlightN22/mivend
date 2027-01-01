import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import {
    allocation,
    amountOf,
    codeOf,
    ctx,
    dataSource,
    draft,
    request,
    resetHarness,
    startHarness,
    stopHarness,
} from './allocation-harness';

beforeAll(startHarness);
afterAll(stopHarness);
beforeEach(resetHarness);

const COUNT_KPI = {
    name: 'Active base',
    unit: 'count',
    additive: false,
    factSource: 'activeUnits',
    definitionVersion: 1,
    filters: [],
    count: { countingUnit: 'partner', window: 'calendarMonth', thresholdAmount: null },
};

// A draft plan is built by the turnover harness, then its KPI is swapped in the rows (a territory plan needs the territory fixtures).
async function draftOf(kpi: object, metric: string): Promise<number> {
    const v = await draft();
    await dataSource.query(`DELETE FROM sales_plan_line WHERE kind = 'partner'`);
    await dataSource.query(`UPDATE sales_plan_line SET metric = $1`, [metric]);
    await dataSource.query(`UPDATE sales_plan_line SET amount = 601 WHERE "subjectId" = 'head-1'`);
    await dataSource.query(
        `UPDATE sales_plan_version SET snapshot = jsonb_set(snapshot, '{kpis}', $1::jsonb)`,
        [JSON.stringify({ [metric]: kpi })],
    );
    return v;
}

describe('head to manager allocation by KPI kind', () => {
    it('splits a count of active partners in whole numbers without losing one', async () => {
        const v = await draftOf(COUNT_KPI, 'base');
        await allocation.apply(ctx, await request(v, 'head-1', { method: 'even' }), true);
        const parts = [await amountOf('mgr-1'), await amountOf('mgr-2')];
        expect(parts.every(Number.isInteger)).toBe(true);
        expect(parts.reduce((a, b) => a + b, 0)).toBe(601);
    });

    it('still refuses a ratio that is not summable up the hierarchy', async () => {
        const v = await draftOf(
            { ...COUNT_KPI, unit: 'money', factSource: 'turnover', count: undefined },
            'ratio',
        );
        const code = await codeOf(
            request(v, 'head-1', { method: 'even' }).then(req => allocation.apply(ctx, req, true)),
        );
        expect(code).toBe('METRIC_NOT_ADDITIVE');
        expect(await amountOf('mgr-1')).toBe(300);
    });
});
