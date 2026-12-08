import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { RequestContext } from '@vendure/core';

import { CreditApprovalKind } from '../../credit-approval-kind';
import { CreditFactsService } from '../../credit-facts.service';
import { ExternalApprovalRequestService } from '../../external-approval-request.service';
import { OrderCreditGuardService } from '../../order-credit-guard.service';
import { openCreditFlowMirror } from '../fixtures/credit-flow-mirror';
import type { CreditFlowMirror } from '../fixtures/credit-flow-mirror';

const ctx = {} as RequestContext;
let mirror: CreditFlowMirror;
let seq = 0;
let picture = { days: 0, amountKopecks: 0, documents: null as unknown };
let assessed: { limitControlled: boolean; exceeded: boolean; overdue: boolean } | null = null;
let balance = 1000;

const placement = (flags: object): string =>
    JSON.stringify({ public: flags, placement: { route: 'manager-confirmation' } });
const OVERDUE = placement({ creditOverdue: true });
const BOTH = placement({ creditLimitExceeded: true, creditOverdue: true });
const DOC = {
    number: 'D-1',
    date: '2026-10-01',
    dueDate: '2026-10-15',
    daysOverdue: 9,
    amountKopecks: 5000,
};

const facts = (): CreditFactsService =>
    new CreditFactsService(
        mirror.connection,
        {
            getForCustomer: async () => ({
                id: 5,
                erpId: 'cp',
                legalName: 'Customer',
                shortName: 'C',
                creditLimit: 100_000,
                creditBalance: balance,
                managerErpId: 'm',
            }),
        } as never,
        { sumUnconfirmedRubles: async () => 0 } as never,
        { pictureFor: async () => picture } as never,
        { assess: async () => assessed } as never,
    );
const kind = (): CreditApprovalKind => new CreditApprovalKind(mirror.connection, facts());
const requests = (): ExternalApprovalRequestService =>
    new ExternalApprovalRequestService(
        mirror.connection,
        [kind()],
        { next: async () => String(++seq).padStart(7, '0') } as never,
        { instanceType: 'central' },
        { softReserveOrder: async () => 0 } as never,
    );
const guard = (): OrderCreditGuardService =>
    new OrderCreditGuardService(mirror.connection, facts());

async function seedOrder(metadata: string | null): Promise<number> {
    const [{ id }] = await mirror.dataSource.query(
        `INSERT INTO "order" ("customFieldsUuid", "customerId", "subTotalWithTax")
         VALUES ($1, 1, 1000) RETURNING id`,
        [randomUUID()],
    );
    if (metadata) {
        await mirror.dataSource.query(
            `INSERT INTO payment ("orderId", state, metadata) VALUES ($1, 'Authorized', $2)`,
            [id, metadata],
        );
    }
    return id;
}

const decide = (id: number, outcome: string): Promise<unknown> =>
    mirror.dataSource.query(
        `UPDATE external_approval_request SET outcome = $2, status = 'completed' WHERE "orderId" = $1
           AND version = (SELECT max(version) FROM external_approval_request WHERE "orderId" = $1)`,
        [id, outcome],
    );
const bodies = async (id: number): Promise<Array<{ credit: Record<string, unknown> }>> =>
    (
        await mirror.dataSource.query(
            `SELECT "requestBody" AS body FROM external_approval_request WHERE "orderId" = $1 ORDER BY version`,
            [id],
        )
    ).map((r: { body: { credit: Record<string, unknown> } }) => r.body);

beforeAll(async () => {
    mirror = await openCreditFlowMirror('credit_overdue_control');
});
afterAll(async () => mirror?.close());
beforeEach(async () => {
    picture = { days: 0, amountKopecks: 0, documents: null };
    assessed = null;
    balance = 1000;
    await mirror.dataSource.query(
        'TRUNCATE "order", payment, external_approval_request, integration_outbox RESTART IDENTITY',
    );
});

describe('the term control on a placed order', () => {
    it('requests approval for overdue debt within the limit, with the documents and the overdue trigger only', async () => {
        picture = { days: 9, amountKopecks: 5000, documents: [DOC] };
        const id = await seedOrder(OVERDUE);
        expect(await requests().ensureRequested(ctx, id)).toBe('created');
        expect((await bodies(id))[0].credit).toMatchObject({
            triggers: ['overdue'],
            overdueDays: 9,
            overdueAmount: 50,
            overdueDocuments: [{ number: 'D-1', amount: 50 }],
        });
    });

    it('carries both triggers when the limit is exceeded and the debt is overdue', async () => {
        picture = { days: 2, amountKopecks: 5000, documents: null };
        balance = 99_999;
        const id = await seedOrder(BOTH);
        await requests().ensureRequested(ctx, id);
        expect((await bodies(id))[0].credit.triggers).toEqual(['limit-exceeded', 'overdue']);
    });

    it('a stale zero balance with a settlement overdue sends days 0 and no overdue trigger', async () => {
        picture = { days: 101, amountKopecks: 5000, documents: [DOC] };
        balance = 0;
        const id = await seedOrder(placement({ creditLimitExceeded: true }));
        await requests().ensureRequested(ctx, id);
        const { credit } = (await bodies(id))[0];
        expect(credit).toMatchObject({ overdueDays: 0, overdueAmount: 0 });
        expect(credit.triggers ?? []).not.toContain('overdue');
    });

    it('sends nothing when the overdue debt was paid since placement', async () => {
        const id = await seedOrder(OVERDUE);
        expect((await facts().load(ctx, id)).required).toBe(false);
        expect(await requests().ensureRequested(ctx, id)).toBe('skipped');
        expect(await bodies(id)).toHaveLength(0);
    });

    it('sends nothing for an order with neither overdue nor excess', async () => {
        const id = await seedOrder(null);
        assessed = { limitControlled: true, exceeded: false, overdue: false };
        expect((await facts().load(ctx, id)).required).toBe(false);
        expect(await guard().blocksSend(ctx, id)).toBe(false);
    });

    it('holds an unflagged order the live check finds overdue', async () => {
        picture = { days: 4, amountKopecks: 5000, documents: null };
        assessed = { limitControlled: true, exceeded: false, overdue: true };
        const id = await seedOrder(null);
        expect(await guard().blocksSend(ctx, id)).toBe(true);
    });
});

describe('the hold, the release and the binding', () => {
    beforeEach(() => {
        picture = { days: 9, amountKopecks: 5000, documents: [DOC] };
    });

    it('holds until approved, keeps a rejected one held, releases an approved one', async () => {
        const id = await seedOrder(OVERDUE);
        expect(await guard().blocksSend(ctx, id)).toBe(true);
        await requests().ensureRequested(ctx, id);
        expect(await guard().blocksSend(ctx, id)).toBe(true);
        await decide(id, 'rejected');
        expect(await guard().blocksSend(ctx, id)).toBe(true);
        await mirror.dataSource.query(`TRUNCATE external_approval_request RESTART IDENTITY`);
        await requests().ensureRequested(ctx, id);
        await decide(id, 'approved');
        expect(await guard().blocksSend(ctx, id)).toBe(false);
    });

    it('does not release an approval after the order total changed, and asks again', async () => {
        const id = await seedOrder(OVERDUE);
        await requests().ensureRequested(ctx, id);
        await decide(id, 'approved');
        await mirror.dataSource.query(`UPDATE "order" SET "subTotalWithTax" = 2000 WHERE id = $1`, [
            id,
        ]);
        expect(await guard().blocksSend(ctx, id)).toBe(true);
        expect(await kind().findUnrequested(ctx, 50)).toEqual([]);
        expect(await requests().ensureRequested(ctx, id)).toBe('created');
        expect(await bodies(id)).toHaveLength(2);
    });

    it('asks again when a control fires that the approval did not cover', async () => {
        picture = { days: 0, amountKopecks: 0, documents: null };
        balance = 99_999;
        const id = await seedOrder(placement({ creditLimitExceeded: true }));
        await requests().ensureRequested(ctx, id);
        await decide(id, 'approved');
        expect(await guard().blocksSend(ctx, id)).toBe(false);
        picture = { days: 5, amountKopecks: 5000, documents: null };
        expect(await guard().blocksSend(ctx, id)).toBe(true);
        await mirror.dataSource.query(
            `INSERT INTO integration_outbox (event_type, status, last_error, payload)
             VALUES ('order.confirmed', 'skipped', 'waiting for a credit limit approval', $1)`,
            [JSON.stringify({ orderId: String(id) })],
        );
        expect(await kind().findUnrequested(ctx, 50)).toEqual([id]);
        await requests().ensureRequested(ctx, id);
        expect((await bodies(id))[1].credit.triggers).toEqual(['limit-exceeded', 'overdue']);
    });

    it('releases a not-required answer and does not ask again, but asks when a control is added', async () => {
        const id = await seedOrder(OVERDUE);
        await requests().ensureRequested(ctx, id);
        await mirror.dataSource.query(
            `UPDATE external_approval_request SET outcome = NULL, status = 'not-required' WHERE "orderId" = $1`,
            [id],
        );
        await mirror.dataSource.query(
            `INSERT INTO integration_outbox (event_type, status, last_error, payload)
             VALUES ('order.confirmed', 'skipped', 'waiting for a credit limit approval', $1)`,
            [JSON.stringify({ orderId: String(id) })],
        );
        expect(await guard().blocksSend(ctx, id)).toBe(false);
        expect(await kind().findUnrequested(ctx, 50)).toEqual([]);
        balance = 99_999;
        expect(await guard().blocksSend(ctx, id)).toBe(true);
    });

    it('re-requests with a new version when the overdue picture changes', async () => {
        const id = await seedOrder(OVERDUE);
        await requests().ensureRequested(ctx, id);
        picture = { days: 12, amountKopecks: 8000, documents: null };
        expect(await requests().ensureRequested(ctx, id)).toBe('created');
        expect((await bodies(id))[1].credit).toMatchObject({ overdueDays: 12, overdueAmount: 80 });
    });

    it('the sweep finds a placed overdue order that has no request yet', async () => {
        const id = await seedOrder(OVERDUE);
        const other = await seedOrder(null);
        expect(await kind().findUnrequested(ctx, 50)).toEqual([id]);
        expect(other).not.toBe(id);
    });
});
