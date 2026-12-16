import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { dropTestSchema } from 'shared';

import { approvalBodyViolations } from '../../request-contract/request-contract';
import { APPROVAL_ID, IDEMPOTENCY_KEY } from '../fixtures/approval-event';
import {
    PARTNER,
    TEMPLATE,
    TRUNCATE,
    ctx,
    resultFor,
    startRebateHarness,
} from './rebate-agreement-harness';
import type { RebateHarness } from './rebate-agreement-harness';

// Real Postgres: the filing writes one outbox row, the result decides the overlap through the partner lock.
const OVERLAP = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const AGREEMENT = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const OTHER = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
let h: RebateHarness;

beforeAll(async () => {
    h = await startRebateHarness('external_rebate_overlap_flow');
});

afterAll(async () => {
    await h.dataSource.destroy();
    await dropTestSchema(h.schema);
});

const items = (stamp: string): string =>
    JSON.stringify(
        [AGREEMENT, OTHER].map((uuid, i) => ({
            kind: 'agreement',
            uuid,
            number: `100000000${i + 1}`,
            version: 1,
            currency: 'RUB',
            periodFrom: '2027-01-01',
            periodTo: '2027-12-31',
            stamp,
            maxAmount: 500_000,
            maxRatePercent: 5,
        })),
    );

async function insertDocument(uuid: string, limit: number): Promise<void> {
    await h.dataSource.query(
        `INSERT INTO rebate_agreement (uuid, number, "partnerUuid", "templateUuid", "templateVersion", currency,
            "periodFrom", "periodTo", "settlementInterval", metric, scale, "limitAmount")
         VALUES ($1, $2, $3, $4, 1, 'RUB', '2027-01-01', '2027-12-31', 'quarter', 'turnover', '[]', $5)`,
        [uuid, `n-${uuid.slice(0, 4)}`, PARTNER, TEMPLATE, limit],
    );
}

async function filed(): Promise<void> {
    const stamps: string[] = [];
    for (const uuid of [AGREEMENT, OTHER]) {
        await insertDocument(uuid, 500_000);
        const [item] = await h.dataSource.query(
            `SELECT md5(concat_ws('|', (to_jsonb(d) - ARRAY['id','uuid','number','status','createdAt','updatedAt','approvalRequestId','publishedToClient','createdByUserId']::text[])::text, '')) AS stamp
               FROM rebate_agreement d WHERE uuid = $1`,
            [uuid],
        );
        stamps.push(item.stamp);
    }
    const rows = JSON.parse(items('x')) as Array<Record<string, unknown>>;
    rows.forEach((row, i) => (row.stamp = stamps[i]));
    await h.dataSource.query(
        `INSERT INTO rebate_overlap_approval (uuid, number, "partnerUuid", status, mode, priority, items, currency, "totalPayout")
         VALUES ($1, '3000000007', $2, 'approval', 'stacking', '[]', $3, 'RUB', 1000000)`,
        [OVERLAP, PARTNER, JSON.stringify(rows)],
    );
    await h.overlapRequests.enqueue(ctx, OVERLAP, 'staff-1');
    await h.dataSource.query(
        `UPDATE external_rebate_agreement_approval_request SET status = 'accepted', "approvalId" = $1, "idempotencyKey" = $2`,
        [APPROVAL_ID, IDEMPOTENCY_KEY],
    );
}

const overlap = async (): Promise<{ status: string; approvalRequestId: string | null }> =>
    (
        await h.dataSource.query(`SELECT status, "approvalRequestId" FROM rebate_overlap_approval`)
    )[0];
const outbox = (): Promise<Array<{ status: string; requestBody: Record<string, unknown> }>> =>
    h.dataSource.query(
        `SELECT status, "requestBody" FROM external_rebate_agreement_approval_request ORDER BY id`,
    );

beforeEach(async () => {
    await h.dataSource.query(TRUNCATE);
    await h.dataSource.query(`TRUNCATE rebate_overlap_approval`);
    await h.dataSource.query(`INSERT INTO partner (uuid, name) VALUES ($1, 'Partner One')`, [
        PARTNER,
    ]);
    await h.dataSource.query(
        `INSERT INTO rebate_template (uuid, key, version, "nameKey", definition, status)
         VALUES ($1, 'rebate-turnover', 1, 'Turnover', '{"maxRatePercent":5}', 'published')`,
        [TEMPLATE],
    );
});

describe('filing an overlap', () => {
    it('queues one request that keeps the published contract, also when filed twice', async () => {
        await filed();
        await h.overlapRequests.enqueue(ctx, OVERLAP, 'staff-1');
        const [row, ...rest] = await outbox();
        expect(rest).toEqual([]);
        expect(approvalBodyViolations(row.requestBody)).toEqual([]);
        expect(row.requestBody).toMatchObject({
            approvalType: 'rebate.overlap',
            documentId: OVERLAP,
            documentVersion: 1,
            rebateOverlap: { policy: 'stacking', totalPayout: 1_000_000 },
        });
    });

    it('stays refused without a sender', async () => {
        const { RebateOverlapApprovalPort } = await import('@mivend/plugin-rebate');
        expect(() => new RebateOverlapApprovalPort().enqueue(ctx, OVERLAP, 'staff-1')).toThrow(
            'APPROVAL_UNAVAILABLE',
        );
    });
});

describe('the decision on an overlap', () => {
    it('approved lifts the guard once and a repeat changes nothing', async () => {
        await filed();
        const message = resultFor(OVERLAP, 'approved');
        expect(await h.results.tryHandle(ctx, message)).toBe('applied');
        expect(await h.results.tryHandle(ctx, message)).toBe('duplicate');
        expect(await overlap()).toEqual({ status: 'approved', approvalRequestId: APPROVAL_ID });
    });

    it('a second result for a decided overlap is ignored', async () => {
        await filed();
        await h.results.tryHandle(ctx, resultFor(OVERLAP, 'approved'));
        const again = resultFor(OVERLAP, 'rejected', { eventId: OVERLAP });
        expect(await h.results.tryHandle(ctx, again)).not.toBe('applied');
        expect((await overlap()).status).toBe('approved');
    });

    it.each([
        ['rejected', 'rejected'],
        ['cancelled', 'cancelled'],
    ] as const)('%s keeps the guard strict', async (outcome, status) => {
        await filed();
        expect(await h.results.tryHandle(ctx, resultFor(OVERLAP, outcome))).toBe('applied');
        expect((await overlap()).status).toBe(status);
    });

    it('a changed document supersedes instead of approving', async () => {
        await filed();
        await h.dataSource.query(`UPDATE rebate_agreement SET "limitAmount" = 1 WHERE uuid = $1`, [
            OTHER,
        ]);
        expect(await h.results.tryHandle(ctx, resultFor(OVERLAP, 'approved'))).toBe('applied');
        expect((await overlap()).status).toBe('superseded');
    });

    it('decides once when two results race', async () => {
        await filed();
        const settled = await Promise.all([
            h.results.tryHandle(ctx, resultFor(OVERLAP, 'approved', { eventId: APPROVAL_ID })),
            h.results.tryHandle(ctx, resultFor(OVERLAP, 'rejected', { eventId: OVERLAP })),
        ]);
        expect(settled.filter(r => r === 'applied')).toHaveLength(1);
        expect(['approved', 'rejected']).toContain((await overlap()).status);
    });

    it('ignores a result for another version', async () => {
        await filed();
        const stale = resultFor(OVERLAP, 'approved', { entityVersion: 3 });
        expect(await h.results.tryHandle(ctx, stale)).toBe('stale');
        expect((await overlap()).status).toBe('approval');
    });
});
