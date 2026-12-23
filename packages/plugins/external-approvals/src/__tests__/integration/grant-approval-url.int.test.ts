import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestConnection, dropTestSchema } from 'shared';

import {
    ActivityApprovalUrlResolver,
    RegistryEntryApprovalUrlResolver,
} from '../../grant/grant-approval-url.resolver';
import { APPROVAL_ID, IDEMPOTENCY_KEY } from '../fixtures/approval-event';
import {
    TRUNCATE,
    ctx,
    fileGrant,
    seedCounterparties,
    startHarness,
} from './grant-approval-harness';
import type { GrantHarness } from './grant-approval-harness';

let h: GrantHarness;
let ids: string[];
const options = { instanceType: 'central', baseUrl: 'https://work.example.com' } as never;

beforeAll(async () => {
    h = await startHarness('external_grant_approval_url');
});

afterAll(async () => {
    await h.dataSource.destroy();
    await dropTestSchema(h.schema);
});

beforeEach(async () => {
    await h.dataSource.query(TRUNCATE);
    ids = await seedCounterparties(h.dataSource);
});

describe('the Work card link of a grant request', () => {
    it('is null before the service answered, then the card of the stored approval id', async () => {
        const connection = createTestConnection(h.dataSource);
        const entryResolver = new RegistryEntryApprovalUrlResolver(connection, options);
        const activityResolver = new ActivityApprovalUrlResolver(connection, options);
        const filed = await fileGrant(h, ids);
        await h.requests.enqueue(ctx, filed.requestId);
        const [entry] = await h.dataSource.query(
            `SELECT id, "grantRequestId" FROM discount_registry_entry`,
        );
        expect(await entryResolver.approvalUrl(ctx, entry)).toBeNull();
        expect(await activityResolver.approvalUrl(ctx, { registryEntryId: entry.id })).toBeNull();
        await h.dataSource.query(
            `UPDATE external_grant_approval_request SET status = 'accepted', "approvalId" = $1, "idempotencyKey" = $2`,
            [APPROVAL_ID, IDEMPOTENCY_KEY],
        );
        const url = `https://work.example.com/approvals/${APPROVAL_ID}`;
        expect(await entryResolver.approvalUrl(ctx, entry)).toBe(url);
        expect(await activityResolver.approvalUrl(ctx, { registryEntryId: entry.id })).toBe(url);
    });

    it('is null for an entry without a grant request and for another request', async () => {
        const connection = createTestConnection(h.dataSource);
        const entryResolver = new RegistryEntryApprovalUrlResolver(connection, options);
        expect(await entryResolver.approvalUrl(ctx, { grantRequestId: null })).toBeNull();
        expect(await entryResolver.approvalUrl(ctx, { grantRequestId: '999999' })).toBeNull();
    });
});
