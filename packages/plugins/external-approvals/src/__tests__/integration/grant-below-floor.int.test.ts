import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { dropTestSchema } from 'shared';
import type { RequestContext } from '@vendure/core';

import {
    TRUNCATE,
    ctx as baseCtx,
    fileGrant,
    grantInput,
    resultFor,
    seedCounterparties,
    startHarness,
} from './grant-approval-harness';
import type { GrantHarness } from './grant-approval-harness';

// Real Postgres: one grant approval plus one floor approval per counterparty, applied under the request lock.
const ctx = {
    ...baseCtx,
    channel: { defaultCurrencyCode: 'RUB' },
    languageCode: 'en',
} as unknown as RequestContext;
let h: GrantHarness;
let ids: string[];

interface Row {
    id: number;
    uuid: string;
    component: string;
    counterpartyId: number;
    documentUuid: string;
    documentKey: string | null;
    requestBody: { lines: Array<Record<string, unknown>> } & Record<string, unknown>;
    [column: string]: unknown;
}

const LINES = [
    {
        variantId: '1',
        referencePrice: 10_000,
        unitPrice: 9_300,
        floorPrice: 9_500,
        purchasePrice: 7_600,
        reason: 'below-floor',
    },
    {
        variantId: '2',
        referencePrice: 10_000,
        unitPrice: 9_300,
        floorPrice: null,
        purchasePrice: null,
        reason: 'no-floor',
    },
];

beforeAll(async () => {
    h = await startHarness('external_grant_below_floor');
    const q = (sql: string): Promise<unknown> => h.dataSource.query(sql);
    await q(
        `CREATE TABLE IF NOT EXISTS product (id serial PRIMARY KEY, "customFieldsExternalid" varchar)`,
    );
    await q(
        `CREATE TABLE IF NOT EXISTS product_translation (id serial PRIMARY KEY, "baseId" int, "languageCode" varchar, name varchar)`,
    );
    await q(
        `CREATE TABLE IF NOT EXISTS product_variant (id serial PRIMARY KEY, "productId" int, sku varchar)`,
    );
});

afterAll(async () => {
    await h.dataSource.destroy();
    await dropTestSchema(h.schema);
});

beforeEach(async () => {
    await h.dataSource.query(TRUNCATE);
    await h.dataSource.query(
        `TRUNCATE product, product_translation, product_variant RESTART IDENTITY`,
    );
    await h.dataSource.query(
        `INSERT INTO product ("customFieldsExternalid") VALUES ('p-erp-1'), ('p-erp-2')`,
    );
    await h.dataSource.query(
        `INSERT INTO product_translation ("baseId", "languageCode", name) VALUES (1, 'en', 'Bolt'), (2, 'en', 'Nut')`,
    );
    await h.dataSource.query(
        `INSERT INTO product_variant ("productId", sku) VALUES (1, 'S1'), (2, 'S2')`,
    );
    ids = await seedCounterparties(h.dataSource);
    h.floor.lines = LINES;
});

const rows = (): Promise<Array<Row>> =>
    h.dataSource.query(
        `SELECT id, uuid, component, "counterpartyId", "documentUuid", "documentKey", status, "approvalId", "idempotencyKey", "requestBody"
           FROM external_grant_approval_request ORDER BY id`,
    );

async function fileBelowFloor(): Promise<{ requestId: number; uuid: string }> {
    const filed = await fileGrant(
        h,
        ids,
        { allowsBelowFloor: true, facetCode: 'brand', facetValueCode: 'acme' },
        ctx,
    );
    return { requestId: filed.requestId, uuid: filed.uuid };
}

// Marks a row as accepted by the approvals service so a result can find it by its approval id.
async function accept(rowId: number): Promise<string> {
    const approvalId = randomUUID();
    await h.dataSource.query(
        `UPDATE external_grant_approval_request SET status = 'accepted', "approvalId" = $2 WHERE id = $1`,
        [rowId, approvalId],
    );
    return approvalId;
}

async function approve(
    row: Row,
    outcome: 'approved' | 'rejected' = 'approved',
    eventOver = {},
): Promise<string | null> {
    const approvalId = await accept(row.id);
    return h.results.tryHandle(
        ctx,
        resultFor(row.documentKey ?? row.documentUuid, outcome, {
            payload: { outcome, approvalId },
            ...eventOver,
        }),
    );
}

const requestState = async (id: number): Promise<Row> =>
    (
        await h.dataSource.query(
            `SELECT status, "floorRequired", "floorApproved", "grantApproved", "allowsBelowFloor" FROM discount_grant_request WHERE id = $1`,
            [id],
        )
    )[0];
const floorLines = (): Promise<Array<Row>> =>
    h.dataSource.query(
        `SELECT "variantId", "approvedPrice" FROM grant_floor_line ORDER BY "variantId"`,
    );
const grants = (): Promise<Array<Row>> =>
    h.dataSource.query(`SELECT number, "allowsBelowFloor" FROM discount_grant`);

describe('filing a grant below the floor', () => {
    it('queues the grant approval and one floor approval per counterparty, each with its own stable document id', async () => {
        const { requestId, uuid } = await fileBelowFloor();
        const all = await rows();
        expect(all.map(r => [r.component, r.counterpartyId > 0])).toEqual([
            ['grant', false],
            ['floor', true],
            ['floor', true],
        ]);
        const floor = all.filter(r => r.component === 'floor');
        expect(new Set(floor.map(r => r.documentKey)).size).toBe(2);
        for (const r of floor) {
            expect(r.documentKey).toBe(`${uuid}:${r.counterpartyId}`);
            expect(r.requestBody).toMatchObject({
                approvalType: 'price.below-floor',
                documentId: r.documentKey,
                currency: 'RUB',
                counterparty: { id: expect.stringMatching(/^cp-/) },
                lines: [
                    {
                        productId: 'p-erp-1',
                        productName: 'Bolt',
                        quantity: 1,
                        price: 93,
                        reason: 'below-floor',
                        floorPrice: 95,
                        purchasePrice: 76,
                    },
                    {
                        productId: 'p-erp-2',
                        productName: 'Nut',
                        quantity: 1,
                        price: 93,
                        reason: 'no-floor',
                    },
                ],
            });
            expect(r.requestBody.lines[1]).not.toHaveProperty('floorPrice');
        }
        expect(await requestState(requestId)).toMatchObject({
            status: 'submitted',
            floorRequired: 2,
            allowsBelowFloor: true,
        });
    });

    it('stores nothing, not even the grant approval, when a position has no ERP id', async () => {
        await h.dataSource.query(`UPDATE product SET "customFieldsExternalid" = NULL WHERE id = 2`);
        const input = grantInput(ids, {
            allowsBelowFloor: true,
            facetCode: 'brand',
            facetValueCode: 'acme',
        });
        await expect(
            h.dataSource.transaction(em =>
                h.work.file({ ...ctx, em } as never, input as never, ids),
            ),
        ).rejects.toThrow(/no ERP id/);
        expect(await rows()).toHaveLength(0);
        expect(await h.dataSource.query(`SELECT id FROM discount_grant_request`)).toHaveLength(0);
    });

    it('a grant with nothing under the floor is a plain grant with no floor approval', async () => {
        h.floor.lines = [];
        const { requestId } = await fileBelowFloor();
        expect((await rows()).map(r => r.component)).toEqual(['grant']);
        expect(await requestState(requestId)).toMatchObject({
            floorRequired: 0,
            allowsBelowFloor: false,
        });
    });
});

describe('the grant applies only when every approval is approved', () => {
    it('waits for the floor approvals after the grant approval, then applies once with the flag', async () => {
        const { requestId } = await fileBelowFloor();
        const [grantRow, floor1, floor2] = await rows();
        expect(await approve(grantRow)).toBe('applied');
        expect((await requestState(requestId)).status).toBe('submitted');
        expect(await grants()).toHaveLength(0);
        expect(await approve(floor1)).toBe('applied');
        expect(await grants()).toHaveLength(0);
        expect(await approve(floor2)).toBe('applied');
        expect((await requestState(requestId)).status).toBe('approved');
        expect(await grants()).toMatchObject([{ allowsBelowFloor: true }]);
        expect(await floorLines()).toEqual([
            { variantId: 1, approvedPrice: 9_300 },
            { variantId: 2, approvedPrice: 9_300 },
        ]);
    });

    it('does not depend on the order of the results', async () => {
        const { requestId } = await fileBelowFloor();
        const [grantRow, floor1, floor2] = await rows();
        await approve(floor2);
        await approve(floor1);
        expect(await grants()).toHaveLength(0);
        await approve(grantRow);
        expect((await requestState(requestId)).status).toBe('approved');
        expect(await grants()).toHaveLength(1);
    });

    it('a refused floor approval settles the request at once; later approvals change nothing', async () => {
        const { requestId } = await fileBelowFloor();
        const [grantRow, floor1, floor2] = await rows();
        expect(await approve(floor1, 'rejected')).toBe('applied');
        expect((await requestState(requestId)).status).toBe('rejected');
        expect(await approve(grantRow)).toBe('stale');
        expect(await approve(floor2)).toBe('stale');
        expect(await grants()).toHaveLength(0);
        expect(await requestState(requestId)).toMatchObject({
            floorApproved: 0,
            grantApproved: false,
        });
    });

    it('creates exactly one grant when the last results arrive together', async () => {
        const { requestId } = await fileBelowFloor();
        const [grantRow, floor1, floor2] = await rows();
        await approve(grantRow);
        await Promise.all([approve(floor1), approve(floor2)]);
        expect((await requestState(requestId)).status).toBe('approved');
        expect(await grants()).toHaveLength(1);
        expect(await requestState(requestId)).toMatchObject({ floorApproved: 2 });
    });

    it('counts a floor approval once when its result is delivered twice', async () => {
        const { requestId } = await fileBelowFloor();
        const [, floor1] = await rows();
        const approvalId = await accept(floor1.id);
        const event = resultFor(floor1.documentKey ?? '', 'approved', {
            payload: { outcome: 'approved', approvalId },
            eventId: randomUUID(),
        });
        expect(await h.results.tryHandle(ctx, event)).toBe('applied');
        expect(await h.results.tryHandle(ctx, event)).toBe('duplicate');
        expect((await requestState(requestId)).floorApproved).toBe(1);
    });

    it('refuses a floor result that names the request uuid instead of its document key', async () => {
        const { uuid } = await fileBelowFloor();
        const [, floor1] = await rows();
        const approvalId = await accept(floor1.id);
        const wrong = resultFor(uuid, 'approved', { payload: { outcome: 'approved', approvalId } });
        expect(await h.results.tryHandle(ctx, wrong)).toBe('stale');
    });
});
