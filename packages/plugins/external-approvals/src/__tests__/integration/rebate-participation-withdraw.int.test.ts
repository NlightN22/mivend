import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestConnection, dropTestSchema } from 'shared';

import { ApprovalsClient } from '../../approvals.client';
import { RebateParticipationApprovalRequestService } from '../../rebate-agreement/rebate-participation-request.service';
import { RebateRequestCancelService } from '../../rebate-agreement/rebate-request-cancel.service';
import { APPROVAL_ID } from '../fixtures/approval-event';
import { ctx, startRebateHarness } from './rebate-agreement-harness';
import type { RebateHarness } from './rebate-agreement-harness';

// Real Postgres: the remaining limit of a rejoin and the withdrawal of its request in the shared rebate outbox.
const PROGRAM = '55555555-5555-4555-8555-555555555555';
const PARTNER = '33333333-3333-4333-8333-333333333333';
const EARLIER = '11111111-1111-4111-8111-111111111111';
const PENDING = '22222222-2222-4222-8222-222222222222';
let h: RebateHarness;
let requests: RebateParticipationApprovalRequestService;
let cancels: RebateRequestCancelService;

const fetchMock = vi.fn(
    async (_url: unknown, _init?: RequestInit) =>
        new Response(JSON.stringify({ state: 'cancelled' }), { status: 200 }),
);
const query = (sql: string): Promise<Array<Record<string, unknown>>> => h.dataSource.query(sql);
const outbox = async (): Promise<Record<string, unknown>> =>
    (await query(`SELECT * FROM external_rebate_agreement_approval_request`))[0];
const file = (): Promise<void> =>
    requests.enqueue(ctx, { participationUuid: PENDING, initiatorErpId: 'staff-1' });

beforeAll(async () => {
    h = await startRebateHarness('external_rebate_participation_withdraw');
    await query(`DROP TABLE rebate_program, rebate_program_participation`);
    await query(
        `CREATE TABLE rebate_program (uuid uuid, number varchar, currency varchar, scale jsonb, "limitPerParticipant" bigint, growth jsonb)`,
    );
    await query(`CREATE TABLE rebate_program_participation (uuid uuid, "programUuid" uuid, "partnerUuid" uuid, attempt int,
        "countedFrom" date, "previousExitDate" date, "rejoinComment" varchar, "goalPartnerCommitmentUuid" uuid, "goalAmount" bigint)`);
    await query(
        `CREATE TABLE IF NOT EXISTS rebate_accrual_slice ("programUuid" uuid, "agreementUuid" uuid, "amountAccrued" bigint)`,
    );
    const connection = createTestConnection(h.dataSource);
    const client = new ApprovalsClient({
        instanceType: 'central',
        baseUrl: 'http://127.0.0.1:1',
        apiKey: 'test-key',
    });
    cancels = new RebateRequestCancelService(connection, client, {
        create: async () => ctx,
    } as never);
    requests = new RebateParticipationApprovalRequestService(connection, {} as never, cancels, {
        instanceType: 'central',
    } as never);
});

afterAll(async () => {
    await h.dataSource.destroy();
    await dropTestSchema(h.schema);
});

beforeEach(async () => {
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockClear();
    await query(
        `TRUNCATE external_rebate_agreement_approval_request, rebate_program, rebate_program_participation, rebate_accrual_slice, rebate_settlement, partner`,
    );
    await query(`INSERT INTO partner (uuid, name) VALUES ('${PARTNER}', 'customer-123')`);
    await query(
        `INSERT INTO rebate_program VALUES ('${PROGRAM}', '2000000001', 'RUB', '[{"ratePercent":2}]', 50000)`,
    );
    for (const uuid of [EARLIER, PENDING]) {
        await query(`INSERT INTO rebate_program_participation (uuid, "programUuid", "partnerUuid", attempt, "countedFrom", "previousExitDate")
            VALUES ('${uuid}', '${PROGRAM}', '${PARTNER}', 1, '2027-05-01', '2027-04-01')`);
    }
});

afterEach(() => vi.unstubAllGlobals());

describe('a rejoin request', () => {
    it('estimates the concession as the limit the partner has left in the program', async () => {
        await query(
            `INSERT INTO rebate_accrual_slice ("programUuid", "agreementUuid", "amountAccrued") VALUES ('${PROGRAM}', '${EARLIER}', 30000)`,
        );
        await file();
        expect(await outbox()).toMatchObject({
            requestBody: { rebateParticipation: { facts: { concessionEstimate: 20000 } } },
        });
    });

    it('withdrawn before it was sent ends locally and is never posted', async () => {
        await file();
        await cancels.markOpen(ctx, PENDING);
        expect(await outbox()).toMatchObject({
            status: 'completed',
            outcome: 'cancelled',
            nextRetryAt: null,
        });
        expect(await cancels.processDue()).toEqual({ cancelClaimed: 0 });
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it('withdrawn after delivery is cancelled in the service exactly once', async () => {
        await file();
        await query(
            `UPDATE external_rebate_agreement_approval_request SET status = 'accepted', "approvalId" = '${APPROVAL_ID}'`,
        );
        await cancels.markOpen(ctx, PENDING);
        await cancels.markOpen(ctx, PENDING);
        const runs = await Promise.all([cancels.processDue(), cancels.processDue()]);
        expect(runs.map(r => r.cancelClaimed).sort()).toEqual([0, 1]);
        await cancels.processDue();
        expect(fetchMock).toHaveBeenCalledTimes(1);
        expect(String(fetchMock.mock.calls[0][0])).toContain(`${APPROVAL_ID}/cancel`);
        expect(await outbox()).toMatchObject({ status: 'completed', outcome: 'cancelled' });
    });

    it('withdrawn after a timed-out send is still delivered and then cancelled', async () => {
        await file();
        await query(`UPDATE external_rebate_agreement_approval_request SET "retryCount" = 1`);
        await cancels.markOpen(ctx, PENDING);
        const row = await outbox();
        expect(row).toMatchObject({ status: 'queued', cancelledAt: null });
        expect(row.nextRetryAt).not.toBeNull();
        await query(
            `UPDATE external_rebate_agreement_approval_request SET status = 'accepted', "approvalId" = '${APPROVAL_ID}'`,
        );
        expect(await cancels.processDue()).toEqual({ cancelClaimed: 1 });
    });

    it('withdrawn while in flight waits for the approval id', async () => {
        await file();
        await query(`UPDATE external_rebate_agreement_approval_request SET status = 'sent'`);
        await cancels.markOpen(ctx, PENDING);
        expect(await cancels.processDue()).toEqual({ cancelClaimed: 0 });
        await query(
            `UPDATE external_rebate_agreement_approval_request SET status = 'accepted', "approvalId" = '${APPROVAL_ID}'`,
        );
        expect(await cancels.processDue()).toEqual({ cancelClaimed: 1 });
    });
});
