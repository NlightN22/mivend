import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { dropTestSchema } from 'shared';

import { APPROVAL_ID, IDEMPOTENCY_KEY } from '../fixtures/approval-event';
import {
    TRUNCATE,
    ctx,
    fileTerm,
    resultFor,
    seedCounterparty,
    startHarness,
    termInput,
} from './credit-term-harness';
import type { Filed, TermHarness } from './credit-term-harness';

// Real Postgres: the unique document version, the request lock and the status guard decide who wins when results race.
let h: TermHarness;

beforeAll(async () => {
    h = await startHarness('external_credit_term_flow');
});

afterAll(async () => {
    await h.dataSource.destroy();
    await dropTestSchema(h.schema);
});

beforeEach(async () => {
    await h.dataSource.query(TRUNCATE);
    await seedCounterparty(h.dataSource);
    h.actor.erpId = 'staff-1';
    h.published.length = 0;
});

const outbox = (): Promise<Array<{ status: string; outcome: string | null; requestBody: never }>> =>
    h.dataSource.query(
        `SELECT status, outcome, "requestBody" FROM external_credit_term_approval_request ORDER BY id`,
    );
const requestRow = async (id: number): Promise<{ status: string; statusReason: string | null }> =>
    (
        await h.dataSource.query(
            `SELECT status, "statusReason" FROM credit_term_request WHERE id = $1`,
            [id],
        )
    )[0];
const override = async (): Promise<number | null> =>
    (await h.dataSource.query(`SELECT "creditTermOverrideExtraDays" AS days FROM counterparty`))[0]
        .days;

async function accepted(over: Record<string, unknown> = {}): Promise<Filed> {
    const filed = await fileTerm(h, over);
    await h.dataSource.query(
        `UPDATE external_credit_term_approval_request SET status = 'accepted', "approvalId" = $1, "idempotencyKey" = $2`,
        [APPROVAL_ID, IDEMPOTENCY_KEY],
    );
    return filed;
}

describe('filing a term extension for approval', () => {
    it('writes the request and one outbox row keyed by the request uuid', async () => {
        const filed = await fileTerm(h);
        const rows = await outbox();
        expect(rows).toHaveLength(1);
        expect(rows[0].requestBody).toMatchObject({
            approvalType: 'credit.term-extension',
            documentId: filed.uuid,
            documentNumber: expect.stringMatching(/^100\d{7}$/),
            documentVersion: 1,
            initiator: { system: 'erp', id: 'staff-1' },
            currency: 'RUB',
            participants: { manager: { system: 'erp', id: 'manager-1' } },
            creditTermExtension: {
                customer: { id: 'cp-1', name: 'Short 1' },
                currentTermDays: 14,
                requestedTermDays: 24,
                overdueDays: 12,
                amount: 5000,
            },
        });
        expect((await requestRow(filed.requestId)).status).toBe('submitted');
        expect(await override()).toBeNull();
    });

    it('uses a new document id for every request', async () => {
        const first = await fileTerm(h);
        const second = await fileTerm(h);
        expect(second.uuid).not.toBe(first.uuid);
        expect(await outbox()).toHaveLength(2);
    });

    it('sends no manager for a counterparty without one and amount 0 without a requested amount', async () => {
        await h.dataSource.query(`UPDATE counterparty SET "managerErpId" = NULL`);
        await fileTerm(h, { requestedAmount: null });
        const [row] = await outbox();
        expect(row.requestBody).not.toHaveProperty('participants');
        expect(row.requestBody).toMatchObject({ creditTermExtension: { amount: 0 } });
    });

    it('refuses without an ERP id, an unknown counterparty, no extra days and no justification', async () => {
        h.actor.erpId = null;
        await expect(fileTerm(h)).rejects.toThrow(/ERP id/);
        h.actor.erpId = 'staff-1';
        await expect(fileTerm(h, { counterpartyErpId: 'nope' })).rejects.toThrow(/not found/);
        await expect(fileTerm(h, { requestedExtraDays: 0 })).rejects.toThrow(/positive/);
        await expect(fileTerm(h, { justification: ' ' })).rejects.toThrow(/justification/);
        expect(await outbox()).toHaveLength(0);
        expect(termInput().requestedExtraDays).toBeGreaterThan(0);
    });

    it('creates exactly one outbox row when enqueued twice at once', async () => {
        const filed = await fileTerm(h);
        await Promise.all([
            h.requests.enqueue(ctx, filed.requestId),
            h.requests.enqueue(ctx, filed.requestId),
        ]);
        expect(await outbox()).toHaveLength(1);
    });
});

describe('applying the result', () => {
    it('applies the extension once on approved and stores a redelivery as a duplicate', async () => {
        const filed = await accepted();
        const message = resultFor(filed.uuid, 'approved');
        expect(await h.results.tryHandle(ctx, message)).toBe('applied');
        expect(await h.results.tryHandle(ctx, message)).toBe('duplicate');
        expect(await h.results.tryHandle(ctx, resultFor(filed.uuid, 'approved'))).toBe('rejected');
        expect(await override()).toBe(10);
        expect(h.published).toHaveLength(1);
        expect((await requestRow(filed.requestId)).status).toBe('approved');
        expect(await outbox()).toMatchObject([{ status: 'completed', outcome: 'approved' }]);
    });

    it.each(['rejected', 'returned', 'cancelled'] as const)(
        'applies nothing on %s and marks the request with it',
        async outcome => {
            const filed = await accepted();
            expect(await h.results.tryHandle(ctx, resultFor(filed.uuid, outcome))).toBe('applied');
            expect(await override()).toBeNull();
            expect(h.published).toHaveLength(0);
            expect((await requestRow(filed.requestId)).status).toBe(outcome);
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
        expect(await override()).toBeNull();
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
