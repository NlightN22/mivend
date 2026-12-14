import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { allocationRefusal, HISTORY_UNAVAILABLE } from '../../allocation-errors';
import {
    allocation,
    amountOf,
    codeOf,
    ctx,
    dataSource,
    draft,
    idOf,
    linesService,
    request,
    resetHarness,
    startHarness,
    state,
    stopHarness,
    stored,
} from './allocation-harness';

beforeAll(startHarness);
afterAll(stopHarness);
beforeEach(resetHarness);

const apply = (versionId: number, parent: string, over = {}): Promise<unknown> =>
    request(versionId, parent, over).then(req => allocation.apply(ctx, req, true));

describe('allocation of a line to its children', () => {
    it('the dry run changes nothing and shows the proposal', async () => {
        const v = await draft();
        const req = await request(v, 'head-1', { method: 'weights', figures: [] });
        req.figures = [
            { lineId: String(await idOf('mgr-1')), value: 2 },
            { lineId: String(await idOf('mgr-2')), value: 1 },
        ];
        const preview = await allocation.preview(ctx, req, true);
        expect(preview.rows.map(r => r.proposedAmount)).toEqual([400, 200]);
        expect(preview.remainder).toBe(0);
        expect(await amountOf('mgr-1')).toBe(300);
        expect(await stored()).toEqual([]);
    });

    it('writes weighted amounts and stores the method', async () => {
        const v = await draft();
        const req = await request(v, 'head-1', { method: 'weights' });
        req.figures = [
            { lineId: String(await idOf('mgr-1')), value: 2 },
            { lineId: String(await idOf('mgr-2')), value: 1 },
        ];
        await allocation.apply(ctx, req, true);
        expect([await amountOf('mgr-1'), await amountOf('mgr-2')]).toEqual([400, 200]);
        expect(await stored()).toEqual([{ method: 'weights', reserveAmount: '0' }]);
    });

    it('keeps a reserve back and shows it in the line remainder', async () => {
        const v = await draft();
        await apply(v, 'head-1', { reserveAmount: 61 });
        expect(await amountOf('mgr-1')).toBe(270);
        expect(await amountOf('mgr-2')).toBe(269);
        const [head] = await linesService.lines(
            ctx,
            v,
            'turnover',
            Number(await idOf('dept-1')),
            {},
            true,
        );
        expect(head.reserve).toBe(61);
        expect(head.allocated).toBe(539);
        expect(head.remainder).toBe(0);
    });

    it('refuses a reserve when the planning model has none', async () => {
        const v = await draft();
        await dataSource.query(`UPDATE planning_model SET "reserveAllowed" = false`);
        expect(await codeOf(apply(v, 'head-1', { reserveAmount: 10 }))).toBe('RESERVE_NOT_ALLOWED');
        expect(await amountOf('mgr-1')).toBe(300);
    });

    it('reads the fact of the chosen period for history and the same dates last year for seasonality', async () => {
        const v = await draft();
        state.historyFigures = new Map([
            [await idOf('mgr-1'), 30],
            [await idOf('mgr-2'), 10],
        ]);
        await apply(v, 'head-1', {
            method: 'history',
            historyFrom: '2026-01-01',
            historyTo: '2026-02-28',
            historyBasis: 'sales',
        });
        expect([await amountOf('mgr-1'), await amountOf('mgr-2')]).toEqual([450, 150]);
        await apply(v, 'head-1', { method: 'seasonality' });
        expect(state.historyCalls.at(-1)).toEqual({
            from: '2026-03-01',
            to: '2026-03-31',
            basis: 'orders',
        });
        expect(await stored()).toEqual([{ method: 'seasonality', reserveAmount: '0' }]);
    });

    it('refuses the whole allocation when the history is unavailable', async () => {
        const v = await draft();
        state.historyFigures = allocationRefusal(HISTORY_UNAVAILABLE, 'x', {
            reason: 'no fact source',
        });
        const code = await codeOf(
            apply(v, 'head-1', {
                method: 'history',
                historyFrom: '2026-01-01',
                historyTo: '2026-01-31',
            }),
        );
        expect(code).toBe(HISTORY_UNAVAILABLE);
        expect(await amountOf('mgr-1')).toBe(300);
    });

    it('refuses all-zero weights and a measure that is not additive', async () => {
        const v = await draft();
        expect(await codeOf(apply(v, 'head-1', { method: 'weights' }))).toBe('NO_BASIS');
        await dataSource.query(
            `UPDATE sales_plan_version SET snapshot = jsonb_set(snapshot, '{kpis,turnover,additive}', 'false')`,
        );
        expect(await codeOf(apply(v, 'head-1'))).toBe('METRIC_NOT_ADDITIVE');
    });

    it('cannot allocate a partner line or a submitted version', async () => {
        const v = await draft();
        expect(await codeOf(apply(v, 'partner-1'))).toBe('FORBIDDEN');
        await dataSource.query(`UPDATE sales_plan_version SET status = 'submitted'`);
        expect(await codeOf(apply(v, 'head-1'))).toBe('USER_INPUT_ERROR');
    });
});
