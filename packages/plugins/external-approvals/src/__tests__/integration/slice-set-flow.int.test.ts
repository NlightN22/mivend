import { describe, expect, it } from 'vitest';
import { markSetEdited } from '@mivend/plugin-sales-planning';
import { createTestConnection } from 'shared';

import { approvalBodyViolations } from '../../request-contract/request-contract';
import { ctx, useSliceSetHarness } from './slice-set-harness';

// Real Postgres: the set lock and the one-open index decide who wins when requests, edits and results race.
const h = useSliceSetHarness('external_slice_set');

const state = (): Promise<{ status: string; contentVersion: number }> =>
    h.one(`SELECT status, "contentVersion" FROM sales_slice_set`);
const approval = (): Promise<{ status: string; comment: string | null; revision: number }> =>
    h.one(
        `SELECT status, comment, revision FROM sales_slice_set_approval ORDER BY id DESC LIMIT 1`,
    );
const outbox = (): Promise<Array<{ status: string; documentVersion: number }>> =>
    h.dataSource.query(
        `SELECT status, "documentVersion" FROM external_slice_set_request ORDER BY id`,
    );
const edit = (setId: number): Promise<void> =>
    markSetEdited(createTestConnection(h.dataSource), ctx, setId);

describe('asking to approve a slice set', () => {
    it('writes one request for a double submit, with a body the contract accepts', async () => {
        const id = await h.seedSet();
        const [a, b] = await Promise.all([h.service.request(ctx, id), h.service.request(ctx, id)]);
        expect(a.id).toBe(b.id);
        expect(await outbox()).toEqual([{ status: 'queued', documentVersion: 1 }]);
        const { requestBody } = await h.one<{ requestBody: unknown }>(
            `SELECT "requestBody" FROM external_slice_set_request`,
        );
        expect(requestBody).toMatchObject({
            approvalType: 'slice-set.approval',
            initiator: { system: 'erp', id: 'head-1' },
            sliceSet: { code: 'focus-brands', dimension: 'brand' },
        });
        expect(approvalBodyViolations(requestBody)).toEqual([]);
        expect((await state()).status).toBe('draft');
    });

    it('lists the names of the members and rules not yet ended (a future start included), never ids', async () => {
        const id = await h.seedSet();
        await h.dataSource.query(
            `INSERT INTO manufacturer ("externalId", name, "isActive") VALUES ('m-1', 'Maker One', true), ('m-2', 'Maker Two', true), ('m-3', 'Maker Three', true)`,
        );
        await h.dataSource.query(
            `INSERT INTO sales_slice_set_member ("setId", "subjectId", "validFrom", "validTo") VALUES
             ($1, 'm-1', current_date - 5, NULL), ($1, 'm-2', current_date - 5, current_date - 1),
             ($1, 'm-3', current_date + 3, NULL)`,
            [id],
        );
        await h.service.request(ctx, id);
        const { requestBody } = await h.one<{ requestBody: { sliceSet: Record<string, unknown> } }>(
            `SELECT "requestBody" FROM external_slice_set_request`,
        );
        expect(requestBody.sliceSet).toMatchObject({
            activeMemberCount: 2,
            activeRuleCount: 0,
            rules: [],
        });
        expect(requestBody.sliceSet.members).toEqual([
            { name: 'Maker One', validFrom: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) },
            { name: 'Maker Three', validFrom: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) },
        ]);
        expect(approvalBodyViolations(requestBody)).toEqual([]);
    });

    it('lists a set whose rows all start later, counts equal to the lengths', async () => {
        const brands = await h.seedSet();
        await h.dataSource.query(
            `INSERT INTO manufacturer ("externalId", name, "isActive") VALUES ('m-9', 'Maker Nine', true)`,
        );
        await h.dataSource.query(
            `INSERT INTO sales_slice_set_member ("setId", "subjectId", "validFrom") VALUES ($1, 'm-9', current_date + 20)`,
            [brands],
        );
        await h.service.request(ctx, brands);
        const products = await h.seedSet('draft', 'product');
        await h.dataSource.query(
            `INSERT INTO sales_slice_set_rule ("setId", exclude, filter, "validFrom") VALUES ($1, false, '{"namePart":"x"}', current_date + 20)`,
            [products],
        );
        await h.service.request(ctx, products);
        const rows = await h.dataSource.query(
            `SELECT "requestBody"->'sliceSet' AS s FROM external_slice_set_request ORDER BY id`,
        );
        const [b, p] = rows.map(
            (r: { s: Record<string, unknown[]> & Record<string, number> }) => r.s,
        );
        expect([b.activeMemberCount, b.members.length, b.activeRuleCount, b.rules.length]).toEqual([
            1, 1, 0, 0,
        ]);
        expect([p.activeMemberCount, p.members.length, p.activeRuleCount, p.rules.length]).toEqual([
            0, 0, 1, 1,
        ]);
        expect(b.members[0]).toMatchObject({ name: 'Maker Nine' });
    });

    it('describes a product rule by names, skipping a closed one', async () => {
        const id = await h.seedSet('draft', 'product');
        await h.dataSource.query(
            `INSERT INTO manufacturer ("externalId", name, "isActive") VALUES ('m-1', 'Maker One', true)`,
        );
        await h.dataSource.query(
            `INSERT INTO sales_slice_set_rule ("setId", exclude, filter, "validFrom", "validTo") VALUES
             ($1, false, '{"manufacturerIds":[1]}', current_date - 5, NULL),
             ($1, true, '{"manufacturerIds":[1]}', current_date - 9, current_date)`,
            [id],
        );
        await h.service.request(ctx, id);
        const { requestBody } = await h.one<{ requestBody: { sliceSet: Record<string, unknown> } }>(
            `SELECT "requestBody" FROM external_slice_set_request`,
        );
        expect(requestBody.sliceSet).toMatchObject({
            activeMemberCount: 0,
            activeRuleCount: 1,
            members: [],
            rules: [{ text: 'Включить: Бренд: Maker One' }],
        });
        expect(approvalBodyViolations(requestBody)).toEqual([]);
    });

    it('refuses an approved set and a requester without an ERP user id', async () => {
        const id = await h.seedSet('approved');
        await expect(h.service.request(ctx, id)).rejects.toThrow('already approved');
        await h.dataSource.query(`UPDATE sales_slice_set SET status = 'draft'`);
        await h.dataSource.query(`UPDATE administrator SET "customFieldsErpid" = NULL`);
        await expect(h.service.request(ctx, id)).rejects.toThrow('ERP user id');
        expect(await outbox()).toEqual([]);
    });
});

describe('the result of the approval', () => {
    it('approves the set once; a redelivered result changes nothing', async () => {
        const id = await h.seedSet();
        await h.service.request(ctx, id);
        const message = await h.message();
        expect(await h.results.tryHandle(ctx, message)).toBe('applied');
        expect(await h.results.tryHandle(ctx, message)).toBe('duplicate');
        expect(await state()).toMatchObject({ status: 'approved' });
        expect(await approval()).toMatchObject({ status: 'approved' });
    });

    it('is stale when the set was edited after the request, and the set stays draft', async () => {
        const id = await h.seedSet();
        await h.service.request(ctx, id);
        await edit(id);
        expect(await h.results.tryHandle(ctx, await h.message())).toBe('stale');
        expect(await state()).toEqual({ status: 'draft', contentVersion: 2 });
        expect(await approval()).toMatchObject({ status: 'stale', comment: null });
        await h.service.request(ctx, id);
        expect(await approval()).toMatchObject({ status: 'pending', revision: 2 });
    });

    it('ends a request the service cancelled as returned with no system text', async () => {
        const id = await h.seedSet();
        await h.service.request(ctx, id);
        const message = await h.message({
            eventType: 'approval.cancelled',
            payload: { outcome: 'cancelled' },
        });
        expect(await h.results.tryHandle(ctx, message)).toBe('applied');
        expect(await approval()).toMatchObject({ status: 'returned', comment: null });
        expect(await state()).toMatchObject({ status: 'draft' });
    });

    it('keeps a rejected set draft with the comment and allows a new request', async () => {
        const id = await h.seedSet();
        await h.service.request(ctx, id);
        const message = await h.message({ payload: { outcome: 'rejected' } });
        expect(await h.results.tryHandle(ctx, message)).toBe('applied');
        expect(await state()).toMatchObject({ status: 'draft' });
        expect(await approval()).toMatchObject({ status: 'rejected' });
        await h.service.request(ctx, id);
        expect(await outbox()).toHaveLength(2);
    });

    it('answers null for an approval that is not a slice set one', async () => {
        expect(await h.results.tryHandle(ctx, JSON.stringify({ eventId: 'x' }))).toBeNull();
    });
});

describe('the sender', () => {
    it('applies a terminal send failure as returned, leaving the set draft', async () => {
        const id = await h.seedSet();
        await h.service.request(ctx, id);
        h.createApproval.mockResolvedValue({ status: 400, body: { message: 'bad' } });
        await h.sender.processDue();
        expect(await state()).toMatchObject({ status: 'draft' });
        expect(await approval()).toMatchObject({ status: 'returned', comment: null });
    });

    it('treats not-required as an automatic approval', async () => {
        const id = await h.seedSet();
        await h.service.request(ctx, id);
        h.createApproval.mockResolvedValue({ status: 200, body: { state: 'not-required' } });
        await h.sender.processDue();
        expect(await state()).toMatchObject({ status: 'approved' });
    });
});

describe('editing an approved set', () => {
    it('returns it to draft and bumps the content version', async () => {
        const id = await h.seedSet('approved');
        await edit(id);
        expect(await state()).toEqual({ status: 'draft', contentVersion: 2 });
    });
});
