import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RequestContext } from '@vendure/core';

import { MAX_RAW_PAYLOAD, handleResultMessage } from '../../approval-result.service';
import type { ApprovalResultService } from '../../approval-result.service';
import { ApprovalRedriveService } from '../../redrive/approval-redrive.service';
import { closeHarness, h, message, openHarness, seed, truncateAll } from './result-pg-harness';
import type { Seed } from './result-pg-harness';

const ctx = {} as RequestContext;
const bus = { publish: vi.fn(async () => undefined) };
let redrive: ApprovalRedriveService;

const handle = (m: Parameters<typeof handleResultMessage>[3]) =>
    handleResultMessage(h.store, bus as never, ctx, m);
const rows = (): Promise<Array<{ id: number; status: string; rawPayload: string | null }>> =>
    h.dataSource.query(`SELECT id, status, "rawPayload" FROM external_approval_result ORDER BY id`);

async function parkRejected(s: Seed): Promise<{ id: number; raw: string }> {
    const raw = message(s).value as string;
    const [{ id }] = await h.dataSource.query(
        `INSERT INTO external_approval_result (uuid, "eventId", "approvalId", "eventType", outcome, status, reason, "rawPayload", "receivedAt")
         VALUES ($1, $2, $3, 'unknown', 'unknown', 'rejected', 'parser said no', $4, now()) RETURNING id`,
        [randomUUID(), JSON.parse(raw).eventId, s.approvalId, raw],
    );
    return { id, raw };
}

beforeAll(async () => {
    await openHarness();
    const results = {
        handle: (m: Parameters<typeof handleResultMessage>[3], c?: RequestContext) =>
            handleResultMessage(h.store, bus as never, c ?? ctx, m),
    } as unknown as ApprovalResultService;
    redrive = new ApprovalRedriveService(h.connection as never, results);
});
afterAll(closeHarness);
beforeEach(async () => {
    bus.publish.mockClear();
    await truncateAll();
});

describe('rejected approval result raw payload and redrive on Postgres', () => {
    it('keeps the raw body of a parse-rejected message and nothing for other statuses', async () => {
        const s = await seed();
        await handle({ value: '{broken', key: 'k', partition: 2, offset: '5' });
        await handle(message(s));
        expect(await rows()).toMatchObject([
            { status: 'rejected', rawPayload: '{broken' },
            { status: 'applied', rawPayload: null },
        ]);
    });

    it('does not store a body over the size cap', async () => {
        await handle({
            value: 'x'.repeat(MAX_RAW_PAYLOAD + 1),
            key: 'k',
            partition: 0,
            offset: '1',
        });
        expect(await rows()).toMatchObject([{ status: 'rejected', rawPayload: null }]);
    });

    it('a body that is still invalid stays rejected with its raw kept', async () => {
        const first = await handle({ value: '{broken', key: 'k', partition: 2, offset: '5' });
        expect(first).toBe('rejected');
        const [{ id }] = await rows();
        expect(await redrive.redrive(ctx, [id])).toEqual([{ id: String(id), outcome: 'REJECTED' }]);
        expect(await rows()).toMatchObject([{ status: 'rejected', rawPayload: '{broken' }]);
    });

    it('a body that is valid now is applied once and the rejected row is replaced', async () => {
        const s = await seed();
        const { id } = await parkRejected(s);
        expect(await redrive.redrive(ctx, [id])).toEqual([{ id: String(id), outcome: 'APPLIED' }]);
        expect(await rows()).toMatchObject([{ status: 'applied', rawPayload: null }]);
        const [order] = await h.dataSource.query(
            `SELECT "customFieldsApprovalstate" s FROM "order" WHERE id=$1`,
            [s.orderId],
        );
        expect(order.s).toBe('APPROVED');
        expect(await redrive.redrive(ctx, [id])).toEqual([
            { id: String(id), outcome: 'NOT_FOUND' },
        ]);
        expect(bus.publish).toHaveBeenCalledTimes(1);
    });

    it('concurrent redrives of one row have exactly one effect', async () => {
        const s = await seed();
        const { id } = await parkRejected(s);
        const out = await Promise.all(Array.from({ length: 6 }, () => redrive.redrive(ctx, [id])));
        const outcomes = out.map(r => r[0].outcome).sort();
        expect(outcomes).toEqual(['APPLIED', ...Array(5).fill('NOT_FOUND')].sort());
        expect(await rows()).toMatchObject([{ status: 'applied' }]);
        expect(bus.publish).toHaveBeenCalledTimes(1);
    });

    it('refuses a row without a payload and a row that is not rejected', async () => {
        const s = await seed();
        await handle(message(s));
        const [{ id: appliedId }] = await rows();
        await h.dataSource.query(
            `INSERT INTO external_approval_result (uuid, "eventId", "approvalId", "eventType", outcome, status, "receivedAt")
             VALUES ($1, 'invalid:0:9', 'a', 'unknown', 'unknown', 'rejected', now())`,
            [randomUUID()],
        );
        const bare = (await rows()).find(r => r.id !== appliedId)!.id;
        expect(await redrive.redrive(ctx, [appliedId, bare])).toEqual([
            { id: String(appliedId), outcome: 'NOT_REJECTED' },
            { id: String(bare), outcome: 'NO_PAYLOAD' },
        ]);
    });
});
