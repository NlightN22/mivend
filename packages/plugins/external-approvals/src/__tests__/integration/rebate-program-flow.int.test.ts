import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestConnection, dropTestSchema } from 'shared';

import { ApprovalsClient } from '../../approvals.client';
import { RebateAgreementRequestSenderService } from '../../rebate-agreement/rebate-agreement-request-sender.service';
import { approvalBodyViolations } from '../../request-contract/request-contract';
import { APPROVAL_ID, IDEMPOTENCY_KEY } from '../fixtures/approval-event';
import { TEMPLATE, TRUNCATE, ctx, resultFor, startRebateHarness } from './rebate-agreement-harness';
import type { RebateHarness } from './rebate-agreement-harness';

// Real Postgres: the program lock and the unique (program, version) outbox row decide who wins when submits or results race.
const PROGRAM = '55555555-5555-4555-8555-555555555555';
const SCOPE = '66666666-6666-4666-8666-666666666666';
let h: RebateHarness;

beforeAll(async () => {
    h = await startRebateHarness('external_rebate_program_flow');
});

afterAll(async () => {
    await h.dataSource.destroy();
    await dropTestSchema(h.schema);
});

beforeEach(async () => {
    await h.dataSource.query(TRUNCATE);
    await h.dataSource.query(`TRUNCATE rebate_program, applicability_scope`);
    h.actor.erpId = 'staff-1';
    h.audience.count = 12;
    await h.dataSource.query(
        `INSERT INTO rebate_template (uuid, key, version, "nameKey", definition, status)
         VALUES ($1, 'rebate-program-turnover', 1, 'Turnover program', $2, 'published')`,
        [
            TEMPLATE,
            JSON.stringify({
                kind: 'program',
                metrics: ['turnover'],
                intervals: ['quarter'],
                goalKinds: ['threshold'],
                budgetPolicies: ['stop'],
            }),
        ],
    );
    await h.dataSource.query(
        `INSERT INTO rebate_program (uuid, number, "templateUuid", "templateVersion", currency, "periodFrom", "periodTo",
            "settlementInterval", metric, scale, "limitProgram", "goalKind", "zeroBaseAllowed", "budgetPolicy")
         VALUES ($1, '2000000001', $2, 1, 'RUB', '2027-01-01', '2027-12-31', 'quarter', 'turnover',
            '[{"threshold":100000,"ratePercent":2}]', 700000, 'threshold', false, 'stop')`,
        [PROGRAM, TEMPLATE],
    );
    await h.dataSource.query(
        `INSERT INTO applicability_scope (uuid, "ownerType", "ownerUuid", purpose, "subjectType")
         VALUES ($1, 'rebate-program', $2, 'main', 'partner')`,
        [SCOPE, PROGRAM],
    );
});

const program = async (): Promise<{ status: string; version: number }> =>
    (await h.dataSource.query(`SELECT status, version FROM rebate_program`))[0];
const outbox = (): Promise<Array<{ status: string; requestBody: Record<string, unknown> }>> =>
    h.dataSource.query(
        `SELECT status, "requestBody" FROM external_rebate_agreement_approval_request ORDER BY id`,
    );
const attempt = (): Promise<unknown> => h.programRequests['lastAttempt'](ctx, PROGRAM);
async function submitted(): Promise<void> {
    await h.programs.submit(ctx, PROGRAM);
    await h.dataSource.query(
        `UPDATE external_rebate_agreement_approval_request SET status = 'accepted', "approvalId" = $1, "idempotencyKey" = $2`,
        [APPROVAL_ID, IDEMPOTENCY_KEY],
    );
}

describe('submitting a mass program', () => {
    it('moves the draft to approval with one outbox row', async () => {
        await h.programs.submit(ctx, PROGRAM);
        expect(await program()).toEqual({ status: 'approval', version: 1 });
        const [row, ...rest] = await outbox();
        expect(rest).toEqual([]);
        expect(row.requestBody).toMatchObject({
            approvalType: 'rebate.program',
            documentId: PROGRAM,
            documentVersion: 1,
            initiator: { system: 'erp', id: 'staff-1' },
            rebateProgram: {
                participantScope: {
                    id: SCOPE,
                    version: 1,
                    name: 'Участники программы № 2000000001',
                    participantsCount: 12,
                },
                facts: { concessionEstimate: 700_000, maxRatePercent: 2, periodDays: 365 },
            },
        });
        expect(await attempt()).toMatchObject({ state: 'waiting', version: 1 });
    });

    it('publishing twice, also in parallel, leaves one request', async () => {
        const settled = await Promise.allSettled([
            h.programs.submit(ctx, PROGRAM),
            h.programs.submit(ctx, PROGRAM),
        ]);
        expect(settled.filter(r => r.status === 'fulfilled')).toHaveLength(1);
        await expect(h.programs.submit(ctx, PROGRAM)).rejects.toMatchObject({
            code: 'BAD_TRANSITION',
        });
        await h.programRequests.enqueue(ctx, {
            programUuid: PROGRAM,
            initiatorErpId: 'staff-1',
            participantsCount: 12,
        });
        expect(await outbox()).toHaveLength(1);
    });

    it('refuses without an ERP id, without participant rules and without a sender, staying a draft', async () => {
        h.actor.erpId = null;
        await expect(h.programs.submit(ctx, PROGRAM)).rejects.toMatchObject({ code: 'NO_ERP_ID' });
        h.actor.erpId = 'staff-1';
        await h.dataSource.query(`TRUNCATE applicability_scope`);
        await expect(h.programs.submit(ctx, PROGRAM)).rejects.toMatchObject({
            code: 'SCOPE_MISSING',
        });
        expect((await program()).status).toBe('draft');
        expect(await outbox()).toEqual([]);
    });

    it('refuses to file when the audience cannot be counted', async () => {
        h.audience.count = null;
        await expect(h.programs.submit(ctx, PROGRAM)).rejects.toMatchObject({
            code: 'SCOPE_UNKNOWN',
        });
        expect((await program()).status).toBe('draft');
    });

    it('rolls the status back when the outbox row cannot be written', async () => {
        await h.dataSource.query(
            `ALTER TABLE external_rebate_agreement_approval_request RENAME TO parked`,
        );
        await expect(h.programs.submit(ctx, PROGRAM)).rejects.toThrow();
        await h.dataSource.query(
            `ALTER TABLE parked RENAME TO external_rebate_agreement_approval_request`,
        );
        expect((await program()).status).toBe('draft');
    });
});

describe('the decision on a mass program', () => {
    it('approved activates it once', async () => {
        await submitted();
        const message = resultFor(PROGRAM, 'approved');
        expect(await h.results.tryHandle(ctx, message)).toBe('applied');
        expect(await h.results.tryHandle(ctx, message)).toBe('duplicate');
        expect(await program()).toEqual({ status: 'active', version: 1 });
    });

    it.each(['rejected', 'returned', 'cancelled'] as const)(
        '%s returns it to a draft as the next version with the comment',
        async outcome => {
            await submitted();
            expect(await h.results.tryHandle(ctx, resultFor(PROGRAM, outcome))).toBe('applied');
            expect(await program()).toEqual({ status: 'draft', version: 2 });
            expect(await attempt()).toMatchObject({ state: outcome, comment: 'Rate is too high' });
            await h.programs.submit(ctx, PROGRAM);
            expect((await outbox()).map(r => r.requestBody.documentVersion)).toEqual([1, 2]);
        },
    );

    it('does not activate when the participant rules changed after filing', async () => {
        await submitted();
        await h.dataSource.query(`UPDATE applicability_scope SET version = 2`);
        expect(await h.results.tryHandle(ctx, resultFor(PROGRAM, 'approved'))).toBe('applied');
        expect(await program()).toEqual({ status: 'draft', version: 2 });
        expect(await attempt()).toMatchObject({ state: 'invalidated' });
    });

    it('ignores another version and decides once when two results race', async () => {
        await submitted();
        const stale = resultFor(PROGRAM, 'approved', { entityVersion: 3 });
        expect(await h.results.tryHandle(ctx, stale)).toBe('stale');
        expect((await program()).status).toBe('approval');
        const settled = await Promise.all([
            h.results.tryHandle(ctx, resultFor(PROGRAM, 'approved', { eventId: APPROVAL_ID })),
            h.results.tryHandle(ctx, resultFor(PROGRAM, 'rejected', { eventId: PROGRAM })),
        ]);
        expect(settled.filter(r => r === 'applied')).toHaveLength(1);
        expect(['active', 'draft']).toContain((await program()).status);
    });
});

describe('delivering a mass program to the approvals service', () => {
    afterEach(() => vi.unstubAllGlobals());

    it('posts the queued body, which keeps the published contract, and waits for the result', async () => {
        const fetchMock = vi.fn(
            async (_url: unknown, _init?: RequestInit) =>
                new Response(JSON.stringify({ approvalId: APPROVAL_ID, state: 'in-progress' }), {
                    status: 201,
                }),
        );
        vi.stubGlobal('fetch', fetchMock);
        await h.programs.submit(ctx, PROGRAM);
        const [queued] = await outbox();
        expect(approvalBodyViolations(queued.requestBody)).toEqual([]);
        const sender = new RebateAgreementRequestSenderService(
            createTestConnection(h.dataSource),
            new ApprovalsClient({
                instanceType: 'central',
                baseUrl: 'http://127.0.0.1:1',
                apiKey: 'test-key',
            }),
            h.documents,
            { create: async () => ctx } as never,
        );
        await sender.processDue();
        expect(fetchMock).toHaveBeenCalledTimes(1);
        expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toEqual(queued.requestBody);
        expect((await outbox())[0].status).toBe('accepted');
        expect(await program()).toEqual({ status: 'approval', version: 1 });
    });
});
