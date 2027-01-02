import { describe, expect, it } from 'vitest';
import { testRequestContext as ctx } from 'shared';

import { usePlanCancelHarness } from './plan-cancel-harness';

// Real Postgres: the plan lock and the one-open index decide who wins when requests and results race.
const h = usePlanCancelHarness('external_plan_cancel');

const requests = (): Promise<
    Array<{ status: string; documentVersion: number; lastError: string }>
> =>
    h.dataSource.query(
        `SELECT status, "documentVersion", "lastError" FROM external_plan_cancel_request ORDER BY id`,
    );
const plan = (): Promise<{ effective: number | null; version: string }> =>
    h.one(
        `SELECT p."effectiveVersionId" AS effective, v.status AS version
           FROM sales_plan p JOIN sales_plan_version v ON v."planId" = p.id AND v."versionNumber" = 1`,
    );
const cancellation = (): Promise<{ status: string; comment: string | null; auto: boolean }> =>
    h.one(`SELECT status, comment, auto FROM sales_plan_cancellation ORDER BY id DESC LIMIT 1`);

describe('asking to cancel an approved plan', () => {
    it('writes one request for a double submit, with the contract body, and keeps the plan active', async () => {
        const s = await h.seedPlan();
        const [a, b] = await Promise.all([
            h.service.request(ctx, s.planId, ' Why '),
            h.service.request(ctx, s.planId, 'Why'),
        ]);
        expect(a.id).toBe(b.id);
        expect(await requests()).toMatchObject([{ status: 'queued', documentVersion: 1 }]);
        const { requestBody } = await h.one<{ requestBody: unknown }>(
            `SELECT "requestBody" FROM external_plan_cancel_request`,
        );
        expect(requestBody).toMatchObject({
            documentId: s.uuid,
            initiator: { system: 'erp', id: 'head-1' },
            currency: 'RUB',
            salesPlanCancellation: {
                reason: 'Why',
                totals: [{ metric: 'turnover', amount: '1000.00' }],
                composition: { customerCount: 1 },
            },
        });
        expect(await plan()).toEqual({ effective: s.versionId, version: 'approved' });
        expect((await h.service.state(ctx, s.planId, true)).canCancel).toBe(false);
    });

    it('sends the count total only when the version has exactly one count top line, never summed', async () => {
        const s = await h.seedPlan();
        const addCount = (metric: string, amount: number): Promise<unknown> =>
            h.dataSource.query(
                `INSERT INTO sales_plan_line ("versionId", kind, "subjectId", metric, "targetAmount", amount)
                 VALUES ($1, 'department', 'dept-1', $2, $3, $3)`,
                [s.versionId, metric, amount],
            );
        const totals = async (): Promise<unknown> => {
            await h.dataSource.query(
                `TRUNCATE external_plan_cancel_request, sales_plan_cancellation`,
            );
            await h.service.request(ctx, s.planId, 'Why');
            const { requestBody } = await h.one<{
                requestBody: { salesPlanCancellation: { totals: unknown } };
            }>(`SELECT "requestBody" FROM external_plan_cancel_request`);
            return requestBody.salesPlanCancellation.totals;
        };
        const kpi = (unit: string): string =>
            JSON.stringify({ unit, ...(unit === 'money' && { factSource: 'turnover' }) });
        await h.dataSource.query(
            `UPDATE sales_plan_version SET snapshot = jsonb_build_object('kpis',
               jsonb_build_object('turnover', $2::jsonb, 'acb-a', $3::jsonb, 'acb-b', $3::jsonb))
             WHERE id = $1`,
            [s.versionId, kpi('money'), kpi('count')],
        );
        await addCount('acb-a', 120);
        expect(await totals()).toEqual([
            { metric: 'turnover', amount: '1000.00' },
            { metric: 'active-customers', amount: '120' },
        ]);
        await addCount('acb-b', 80);
        expect(await totals()).toEqual([{ metric: 'turnover', amount: '1000.00' }]);
    });

    it('totals a custom money KPI by its fact source, once per metric, and skips one without a source', async () => {
        const s = await h.seedPlan();
        const kpi = (factSource: string | null): string =>
            JSON.stringify({ unit: 'money', factSource });
        await h.dataSource.query(
            `UPDATE sales_plan_version SET snapshot = jsonb_build_object('kpis', jsonb_build_object(
               'turnover', $2::jsonb, 'custom-sales', $2::jsonb, 'custom-profit', $3::jsonb,
               'no-source', $4::jsonb, 'constructor', $5::jsonb))
             WHERE id = $1`,
            [s.versionId, kpi('turnover'), kpi('gross-profit'), kpi(null), kpi('constructor')],
        );
        for (const [metric, amount] of [
            ['custom-sales', 5],
            ['custom-profit', 200],
            ['no-source', 7],
            ['constructor', 9],
        ] as const) {
            await h.dataSource.query(
                `INSERT INTO sales_plan_line ("versionId", kind, "subjectId", metric, "targetAmount", amount)
                 VALUES ($1, 'department', 'dept-1', $2, $3, $3)`,
                [s.versionId, metric, amount],
            );
        }
        await h.service.request(ctx, s.planId, 'Why');
        const { requestBody } = await h.one<{
            requestBody: { salesPlanCancellation: { totals: unknown } };
        }>(`SELECT "requestBody" FROM external_plan_cancel_request`);
        expect(requestBody.salesPlanCancellation.totals).toEqual([
            { metric: 'turnover', amount: '1000.00' },
            { metric: 'gross-profit', amount: '2.00' },
        ]);
    });

    it('refuses a blank or long reason, no active version and a foreign scope', async () => {
        const s = await h.seedPlan();
        await expect(h.service.request(ctx, s.planId, '  ')).rejects.toThrow(/reason/);
        await expect(h.service.request(ctx, s.planId, 'x'.repeat(2001))).rejects.toThrow(/reason/);
        h.scope = { kind: 'own', administratorId: '2', callerErpId: 'other' };
        await expect(h.service.request(ctx, s.planId, 'Why')).rejects.toThrow(
            /not currently authorized|forbidden/i,
        );
        expect((await h.service.state(ctx, s.planId, true)).canCancel).toBe(false);
        h.scope = { kind: 'all', administratorId: '1', callerErpId: 'head-1' };
        expect((await h.service.state(ctx, s.planId, false)).canCancel).toBe(false);
        await h.dataSource.query(`UPDATE sales_plan SET "periodEnd" = '2020-01-01'`);
        expect(await h.service.state(ctx, s.planId, true)).toMatchObject({
            canCancel: true,
            periodEnded: true,
        });
        await h.dataSource.query(`UPDATE sales_plan SET "effectiveVersionId" = NULL`);
        await expect(h.service.request(ctx, s.planId, 'Why')).rejects.toThrow(/approved, active/);
        expect(await requests()).toHaveLength(0);
    });
});

describe('the result of a cancellation', () => {
    it('applies an approval that arrives before the HTTP answer is recorded, once', async () => {
        const s = await h.seedPlan();
        await h.service.request(ctx, s.planId, 'Why');
        h.createApproval.mockImplementation(async () => {
            const value = await h.message({ payload: { auto: true, decisions: [] } });
            await expect(h.results.tryHandle(ctx, value)).resolves.toBe('applied');
            await expect(h.results.tryHandle(ctx, value)).resolves.toBe('duplicate');
            return { status: 201, body: { state: 'in-progress', approvalId: 'late' } };
        });
        await h.sender.processDue();
        expect(await plan()).toEqual({ effective: null, version: 'cancelled' });
        expect(await cancellation()).toMatchObject({ status: 'approved', auto: true });
        expect((await requests())[0].status).toBe('completed');
    });

    it('keeps the plan active on a rejection, with the comment, and sends the next request as version 2', async () => {
        const s = await h.seedPlan();
        await h.service.request(ctx, s.planId, 'Why');
        const decisions = [
            {
                step: 's1',
                userId: 'u',
                action: 'reject' as const,
                comment: 'Keep it',
                decidedAt: '2026-01-01T10:00:00Z',
            },
        ];
        await h.results.tryHandle(
            ctx,
            await h.message({ payload: { outcome: 'rejected', decisions } }),
        );
        expect(await plan()).toEqual({ effective: s.versionId, version: 'approved' });
        expect(await cancellation()).toMatchObject({ status: 'rejected', comment: 'Keep it' });
        await h.service.request(ctx, s.planId, 'Again');
        expect((await requests()).map(r => r.documentVersion)).toEqual([1, 2]);
    });

    it('stores a result for another version as stale and changes nothing', async () => {
        const s = await h.seedPlan();
        await h.service.request(ctx, s.planId, 'Why');
        await expect(h.results.tryHandle(ctx, await h.message({ entityVersion: 9 }))).resolves.toBe(
            'stale',
        );
        expect((await cancellation()).status).toBe('pending');
    });

    it('is stale when a newer revision became effective meanwhile', async () => {
        const s = await h.seedPlan();
        await h.service.request(ctx, s.planId, 'Why');
        await h.dataSource.query(`UPDATE sales_plan SET "effectiveVersionId" = 999`);
        await expect(h.results.tryHandle(ctx, await h.message())).resolves.toBe('stale');
        expect((await cancellation()).status).toBe('stale');
        expect((await plan()).version).toBe('approved');
    });

    it('serialises with the approval of a newer revision: the newer version stays effective', async () => {
        const s = await h.seedPlan();
        await h.service.request(ctx, s.planId, 'Why');
        const { id: next } = await h.one<{ id: number }>(
            `INSERT INTO sales_plan_version (uuid, "planId", "versionNumber", status, basis, "createdByAdministratorId")
             VALUES (gen_random_uuid(), $1, 2, 'submitted', 'orders', '1') RETURNING id`,
            [s.planId],
        );
        const value = await h.message();
        await Promise.all([
            h.results.tryHandle(ctx, value),
            h.lifecycle.applyDecision(ctx, {
                versionId: next,
                entityVersion: 2,
                outcome: 'approved',
                decidedBy: 'x',
            }),
        ]);
        expect((await plan()).effective).toBe(next);
        expect((await cancellation()).status).toBe('stale');
        expect((await plan()).version).toBe('superseded');
    });
});

describe('delivering the request', () => {
    it('returns the cancellation with the reason on a terminal answer and leaves the plan active', async () => {
        const s = await h.seedPlan();
        await h.service.request(ctx, s.planId, 'Why');
        h.createApproval.mockResolvedValue({ status: 400, body: { detail: 'unknown type' } });
        await h.sender.processDue();
        expect(await cancellation()).toMatchObject({
            status: 'returned',
            comment: expect.stringContaining('400'),
        });
        expect((await plan()).effective).toBe(s.versionId);
    });

    it('retries a server error with the same body and key', async () => {
        const s = await h.seedPlan();
        await h.service.request(ctx, s.planId, 'Why');
        h.createApproval.mockResolvedValue({ status: 503, body: {} });
        await h.sender.processDue();
        await h.dataSource.query(
            `UPDATE external_plan_cancel_request SET "nextRetryAt" = now() - interval '1 minute'`,
        );
        await h.sender.processDue();
        expect(h.createApproval.mock.calls[1]).toEqual(h.createApproval.mock.calls[0]);
        expect((await requests())[0].status).toBe('queued');
        expect((await cancellation()).status).toBe('pending');
    });
});
