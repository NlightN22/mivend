import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { dropTestSchema } from 'shared';

import { approvalBodyViolations } from '../../request-contract/request-contract';
import { APPROVAL_ID, IDEMPOTENCY_KEY } from '../fixtures/approval-event';
import {
    TRUNCATE,
    actorScope,
    ctx,
    fileGrant,
    fileMarketingGrant,
    grantInput,
    resultFor,
    seedCounterparties,
    startHarness,
} from './grant-approval-harness';
import type { Filed, GrantHarness } from './grant-approval-harness';

// Real Postgres: the unique document version, the request lock and the status guard decide who wins when results race.
let h: GrantHarness;
let ids: string[];

beforeAll(async () => {
    h = await startHarness('external_grant_approvals');
});

afterAll(async () => {
    await h.dataSource.destroy();
    await dropTestSchema(h.schema);
});

beforeEach(async () => {
    await h.dataSource.query(TRUNCATE);
    ids = await seedCounterparties(h.dataSource);
});

const outbox = (): Promise<
    Array<{
        status: string;
        outcome: string | null;
        requestBody: { discountGrant: { number: string } };
    }>
> =>
    h.dataSource.query(
        `SELECT status, outcome, "requestBody" FROM external_grant_approval_request ORDER BY id`,
    );
const requestRow = async (id: number): Promise<{ status: string; statusReason: string | null }> =>
    (
        await h.dataSource.query(
            `SELECT status, "statusReason" FROM discount_grant_request WHERE id = $1`,
            [id],
        )
    )[0];
const registryStatus = async (): Promise<string> =>
    (await h.dataSource.query(`SELECT status FROM discount_registry_entry`))[0].status;
const grants = (): Promise<Array<{ number: string; scopeType: string }>> =>
    h.dataSource.query(`SELECT number, "scopeType" FROM discount_grant`);

async function accepted(
    over: Record<string, unknown> = {},
    forIds: string[] = ids,
    everyone = false,
): Promise<Filed> {
    const filed = everyone ? await fileMarketingGrant(h, over) : await fileGrant(h, forIds, over);
    await h.dataSource.query(
        `UPDATE external_grant_approval_request SET status = 'accepted', "approvalId" = $1, "idempotencyKey" = $2`,
        [APPROVAL_ID, IDEMPOTENCY_KEY],
    );
    return filed;
}

describe('filing a grant for approval', () => {
    it('writes the request, a pending registry entry and one outbox row keyed by the request uuid', async () => {
        const filed = await fileGrant(h, ids);
        await h.requests.enqueue(ctx, filed.requestId);
        const rows = await outbox();
        expect(rows).toHaveLength(1);
        expect(rows[0].requestBody).toMatchObject({
            approvalType: 'discount.grant',
            documentId: filed.uuid,
            documentVersion: 1,
            initiator: { system: 'erp', id: 'staff-1' },
            discountGrant: {
                discountRuleId: `portal-${filed.uuid}`,
                percent: 7,
                validTo: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
                facts: expect.objectContaining({ commitmentLevel: 'own' }),
                counterparties: [
                    { id: 'cp-1', name: 'Short 1' },
                    { id: 'cp-2', name: 'Short 2' },
                ],
            },
        });
        expect(rows[0].requestBody.discountGrant.number).toMatch(/^[0-9]+$/);
        const [entry] = await h.dataSource.query(`SELECT id FROM discount_registry_entry`);
        expect(rows[0].requestBody).toMatchObject({
            documentUrl: `https://manager.example.com/commercial-terms/special-terms/${entry.id}`,
        });
        expect(await registryStatus()).toBe('pending');
        expect((await requestRow(filed.requestId)).status).toBe('submitted');
    });

    it('files a markup for named counterparties with a negative percent and never for everyone', async () => {
        const markup = { benefitType: 'markup', percent: -10, commitmentMissAction: 'stop' };
        await expect(fileGrant(h, [], { ...markup, counterpartyIds: [] })).rejects.toThrow(
            /COUNTERPARTIES_REQUIRED/,
        );
        await expect(fileMarketingGrant(h, { ...markup, counterpartyIds: [] })).rejects.toThrow(
            /named counterparties/,
        );
        const filed = await fileGrant(h, ids, markup);
        const [row] = await outbox();
        expect(row.requestBody).toMatchObject({
            documentId: filed.uuid,
            discountGrant: {
                percent: -10,
                benefitKind: 'markup',
                unmetConsequence: 'stop-further-application',
                justification: 'Volume held steady',
            },
        });
        expect(approvalBodyViolations(row.requestBody)).toEqual([]);
    });

    it('files a promotion for everyone with scope all-customers and no counterparty list', async () => {
        const filed = await fileMarketingGrant(h, { counterpartyIds: [] });
        await h.requests.enqueue(ctx, filed.requestId);
        const [row] = await outbox();
        expect(row.requestBody).toMatchObject({
            approvalType: 'discount.grant',
            documentId: filed.uuid,
            discountGrant: { scope: 'all-customers', percent: 7 },
        });
        expect(row.requestBody.discountGrant).not.toHaveProperty('counterparties');
        expect(await registryStatus()).toBe('pending');
    });

    it('sends a renewal under its own document id with the replaced rule named', async () => {
        const first = await fileGrant(h, ids);
        const renewal = await fileGrant(h, ids, { supersedesDiscountRuleId: first.ruleErpId });
        expect(renewal.uuid).not.toBe(first.uuid);
        const [, second] = await outbox();
        expect(second.requestBody).toMatchObject({
            documentId: renewal.uuid,
            discountGrant: { supersedesDiscountRuleId: first.ruleErpId },
        });
    });

    it('refuses a login without an ERP id, an unknown counterparty and a percent out of range', async () => {
        Object.assign(h.work, { accessScope: actorScope(null) });
        await expect(h.work.file(ctx, grantInput(ids) as never, ids)).rejects.toThrow(/ERP id/);
        Object.assign(h.work, { accessScope: actorScope('staff-1') });
        await expect(h.work.file(ctx, grantInput(['999999']) as never, ['999999'])).rejects.toThrow(
            /unknown/,
        );
        await expect(
            h.work.file(ctx, grantInput(ids, { percent: 101 }) as never, ids),
        ).rejects.toThrow(/percent/);
        expect(await outbox()).toHaveLength(0);
    });

    it('creates exactly one outbox row when enqueued twice at once', async () => {
        const filed = await fileGrant(h, ids);
        await Promise.all([
            h.requests.enqueue(ctx, filed.requestId),
            h.requests.enqueue(ctx, filed.requestId),
        ]);
        expect(await outbox()).toHaveLength(1);
    });
});

describe('applying the result', () => {
    it('creates one company-wide grant (scope all) on approved and stores a redelivery as a duplicate', async () => {
        const filed = await accepted({ counterpartyIds: [] }, [], true);
        const message = resultFor(filed.uuid, 'approved');
        expect(await h.results.tryHandle(ctx, message)).toBe('applied');
        expect(await h.results.tryHandle(ctx, message)).toBe('duplicate');
        const rows = await grants();
        expect(rows).toHaveLength(1);
        expect(rows[0].scopeType).toBe('all');
        expect(await registryStatus()).toBe('materialized');
    });

    it('never widens a customer grant to company-wide when its counterparties vanish before the result', async () => {
        const filed = await accepted();
        await h.dataSource.query(`DELETE FROM counterparty`);
        expect(await h.results.tryHandle(ctx, resultFor(filed.uuid, 'approved'))).toBe('applied');
        const rows = await grants();
        expect(rows).toHaveLength(1);
        expect(rows[0].scopeType).toBe('customer');
    });

    it('applies one company-wide grant when two copies of the result race', async () => {
        const filed = await accepted({ counterpartyIds: [] }, [], true);
        const message = resultFor(filed.uuid, 'approved');
        const outcomes = await Promise.all([
            h.results.tryHandle(ctx, message),
            h.results.tryHandle(ctx, message),
        ]);
        expect(outcomes.filter(o => o === 'applied')).toHaveLength(1);
        expect(await grants()).toHaveLength(1);
    });

    it('creates the grant once on approved and stores a redelivery as a duplicate', async () => {
        const filed = await accepted();
        const message = resultFor(filed.uuid, 'approved');
        expect(await h.results.tryHandle(ctx, message)).toBe('applied');
        expect(await h.results.tryHandle(ctx, message)).toBe('duplicate');
        expect(await h.results.tryHandle(ctx, resultFor(filed.uuid, 'approved'))).toBe('rejected');
        expect(await grants()).toHaveLength(1);
        expect((await grants())[0].scopeType).toBe('customer');
        expect((await requestRow(filed.requestId)).status).toBe('approved');
        expect(await registryStatus()).toBe('materialized');
        expect(await outbox()).toMatchObject([{ status: 'completed', outcome: 'approved' }]);
        const [{ count }] = await h.dataSource.query(
            `SELECT COUNT(*)::int AS count FROM discount_rule WHERE "erpId" = $1`,
            [filed.ruleErpId],
        );
        expect(count).toBe(1);
    });

    it('does not create an expired grant when the approval finishes after validTo', async () => {
        const filed = await accepted();
        await h.dataSource.query(
            `UPDATE discount_grant_request SET payload = jsonb_set(payload, '{validTo}', '"2020-01-01T00:00:00.000Z"')`,
        );
        expect(await h.results.tryHandle(ctx, resultFor(filed.uuid, 'approved'))).toBe('applied');
        expect(await grants()).toHaveLength(0);
        expect(await requestRow(filed.requestId)).toMatchObject({
            status: 'expired',
            statusReason: expect.stringMatching(/validity end/),
        });
        expect(await registryStatus()).toBe('expired');
    });

    it.each(['rejected', 'returned', 'cancelled'] as const)(
        'creates no grant on %s and marks the request and the entry with it',
        async outcome => {
            const filed = await accepted();
            expect(await h.results.tryHandle(ctx, resultFor(filed.uuid, outcome))).toBe('applied');
            expect(await grants()).toHaveLength(0);
            expect((await requestRow(filed.requestId)).status).toBe(outcome);
            expect(await registryStatus()).toBe(outcome);
        },
    );

    it('stores a result for another version or document as stale and changes nothing', async () => {
        const filed = await accepted();
        expect(
            await h.results.tryHandle(ctx, resultFor(filed.uuid, 'approved', { entityVersion: 2 })),
        ).toBe('stale');
        expect(
            await h.results.tryHandle(
                ctx,
                resultFor(filed.uuid, 'approved', { entityId: randomUUID() }),
            ),
        ).toBe('stale');
        expect(await grants()).toHaveLength(0);
        expect((await requestRow(filed.requestId)).status).toBe('submitted');
    });

    it('leaves a message of another approval to the other handlers', async () => {
        const filed = await accepted();
        const other = resultFor(filed.uuid, 'approved', {
            payload: { approvalId: randomUUID() },
            causationId: randomUUID(),
        });
        expect(await h.results.tryHandle(ctx, other)).toBeNull();
    });
});
