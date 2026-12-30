import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { RequestContext } from '@vendure/core';
import { dropTestSchema } from 'shared';

import { approvalBodyViolations } from '../../request-contract/request-contract';
import {
    TRUNCATE,
    ctx as baseCtx,
    fileGrant,
    seedCounterparties,
    startHarness,
} from './grant-approval-harness';
import type { GrantHarness } from './grant-approval-harness';

// Real Postgres: the facts come from the filed scope, and a repeated enqueue keeps the one outbox row.
const ctx = {
    ...baseCtx,
    channel: { defaultCurrencyCode: 'RUB' },
} as unknown as RequestContext;
let h: GrantHarness;
let ids: string[];

beforeAll(async () => {
    h = await startHarness('external_grant_approver_facts');
});

afterAll(async () => {
    await h.dataSource.destroy();
    await dropTestSchema(h.schema);
});

beforeEach(async () => {
    await h.dataSource.query(TRUNCATE);
    ids = await seedCounterparties(h.dataSource);
    h.economics.answer = { available: false, lines: [] };
});

const bodies = (): Promise<Array<{ requestBody: Record<string, unknown> }>> =>
    h.dataSource.query(`SELECT "requestBody" FROM external_grant_approval_request ORDER BY id`);

describe('the approver facts of a grant request', () => {
    it('sends the readable estimate in minor units, the facet scope and the counterparty count', async () => {
        h.economics.answer = {
            available: true,
            lines: [{ currency: ctx.channel.defaultCurrencyCode, cost: '12.34' }],
        };
        const filed = await fileGrant(
            h,
            ids,
            {
                facetCode: 'manufacturer',
                facetValueCode: 'brand-1',
            },
            ctx,
        );
        await h.requests.enqueue(ctx, filed.requestId);
        await h.requests.enqueue(ctx, filed.requestId);
        const rows = await bodies();
        expect(rows).toHaveLength(1);
        expect(rows[0].requestBody).toMatchObject({
            discountGrant: {
                facts: {
                    concessionEstimate: 1234,
                    brandIds: ['brand-1'],
                    categoryIds: [],
                    scopeSize: ids.length,
                },
            },
        });
        expect(approvalBodyViolations(rows[0].requestBody)).toEqual([]);
    });

    it('files the funding shares into the registry row and tells the approver in the justification', async () => {
        const filed = await fileGrant(
            h,
            ids,
            { fundingOwnPercent: 30, fundingSupplierPercent: 70 },
            ctx,
        );
        await h.requests.enqueue(ctx, filed.requestId);
        const [row] = await bodies();
        const grant = (row.requestBody as { discountGrant: { justification: string } })
            .discountGrant;
        expect(grant.justification).toContain('FUNDING: own 30%, supplier 70%');
        expect(approvalBodyViolations(row.requestBody)).toEqual([]);
        const [entry] = await h.dataSource.query(
            `SELECT "fundingOwnPercent"::float8 AS own, "fundingSupplierPercent"::float8 AS supplier FROM discount_registry_entry`,
        );
        expect(entry).toEqual({ own: 30, supplier: 70 });
    });

    it('adds nothing and stores null when no share is stated', async () => {
        const filed = await fileGrant(h, ids, {}, ctx);
        await h.requests.enqueue(ctx, filed.requestId);
        const [row] = await bodies();
        const grant = (row.requestBody as { discountGrant: { justification: string } })
            .discountGrant;
        expect(grant.justification).not.toContain('FUNDING');
        const [entry] = await h.dataSource.query(
            `SELECT "fundingOwnPercent" AS own, "fundingSupplierPercent" AS supplier FROM discount_registry_entry`,
        );
        expect(entry).toEqual({ own: null, supplier: null });
    });

    it('sends null, never zero, when the economics are unreadable', async () => {
        const filed = await fileGrant(h, ids, {}, ctx);
        await h.requests.enqueue(ctx, filed.requestId);
        const [row] = await bodies();
        expect(row.requestBody).toMatchObject({
            discountGrant: { facts: { concessionEstimate: null } },
        });
    });
});
