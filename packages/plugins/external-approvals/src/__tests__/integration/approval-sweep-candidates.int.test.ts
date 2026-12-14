import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { RequestContext } from '@vendure/core';

import { CreditApprovalKind } from '../../credit-approval-kind';
import { HELD_PAYMENT_ORDERS_SQL, OVER_LIMIT_PLACEMENT_SQL } from '../../credit-facts.service';
import { openCreditFlowMirror } from '../fixtures/credit-flow-mirror';
import type { CreditFlowMirror } from '../fixtures/credit-flow-mirror';

const SKIP_REASON = 'waiting for a credit limit approval';
// The sweep's selection before the candidate pre-filter.
const UNFILTERED = `SELECT o.id FROM "order" o
    WHERE o.state <> 'Cancelled' AND o."customFieldsUuid" IS NOT NULL
      AND o."customFieldsApprovalstate" <> 'NEEDS_MANAGER_DECISION'
      AND o."updatedAt" < now() - interval '5 minutes'
      AND (${OVER_LIMIT_PLACEMENT_SQL}
           OR EXISTS (SELECT 1 FROM integration_outbox e
                       WHERE e.event_type = 'order.confirmed' AND e.status = 'skipped' AND e.last_error = $1
                         AND e.payload ->> 'orderId' = o.id::text))
      AND NOT EXISTS (SELECT 1 FROM external_approval_request r
                       WHERE r."orderUuid"::text = o."customFieldsUuid" AND r."approvalType" = 'credit.limit-exceeded')
    ORDER BY o."updatedAt" ASC`;

const ctx = {} as RequestContext;
let mirror: CreditFlowMirror;

const metadata = (i: number): string =>
    JSON.stringify({
        public: { creditLimitExceeded: i % 3 === 0, creditOverdue: i % 5 === 0 },
        placement: { route: i % 4 === 0 ? 'payment' : 'manager-confirmation' },
    });

beforeAll(async () => {
    mirror = await openCreditFlowMirror('approval_sweep_candidates');
    const db = mirror.dataSource;
    for (let i = 1; i <= 120; i++) {
        const [{ id }] = await db.query(
            `INSERT INTO "order" ("customFieldsUuid", state, "customFieldsApprovalstate", "updatedAt")
             VALUES ($1, $2, $3, now() - ($4 * interval '1 minute')) RETURNING id`,
            [
                i % 17 === 0 ? null : randomUUID(),
                i % 11 === 0 ? 'Cancelled' : 'PaymentAuthorized',
                i % 13 === 0 ? 'NEEDS_MANAGER_DECISION' : 'NOT_REQUIRED',
                i % 19 === 0 ? 1 : 1000 - i,
            ],
        );
        await db.query(
            `INSERT INTO payment ("orderId", state, metadata, "createdAt")
             VALUES ($1, $2, $3, now() - interval '2 hours')`,
            [id, i % 23 === 0 ? 'Declined' : 'Authorized', metadata(i)],
        );
        // A later placement replaces the earlier one.
        if (i % 7 === 0) {
            await db.query(
                `INSERT INTO payment ("orderId", state, metadata) VALUES ($1, 'Authorized', $2)`,
                [id, metadata(1)],
            );
        }
        if (i % 8 === 1) {
            await db.query(
                `INSERT INTO integration_outbox (event_type, status, last_error, payload)
                 VALUES ('order.confirmed', 'skipped', $1, $2)`,
                [SKIP_REASON, JSON.stringify({ orderId: i % 16 === 1 ? id : String(id) })],
            );
        }
    }
    await db.query(`INSERT INTO integration_outbox (event_type, status, last_error, payload)
        VALUES ('order.confirmed', 'skipped', 'waiting for a credit limit approval', '{"orderId":"x"}')`);
    const [, predicate] = HELD_PAYMENT_ORDERS_SQL.split(/WHERE/);
    await db.query(
        `CREATE INDEX "IDX_payment_held_placement" ON payment ("orderId") WHERE ${predicate.replace(/p\./g, '')}`,
    );
    await db.query('ANALYZE payment');
});
afterAll(async () => mirror?.close());

describe('the credit sweep candidates', () => {
    it('selects exactly the orders the unfiltered scan selected, in the same order', async () => {
        const expected = (await mirror.dataSource.query(UNFILTERED, [SKIP_REASON])).map(
            (r: { id: number }) => r.id,
        );
        const kind = new CreditApprovalKind(mirror.connection, {} as never);
        expect(expected.length).toBeGreaterThan(10);
        expect(await kind.findUnrequested(ctx, 1000)).toEqual(expected);
    });

    it('can answer the held-placement lookup from the partial index', async () => {
        const plan = await mirror.dataSource.transaction(async manager => {
            await manager.query('SET LOCAL enable_seqscan = off');
            return manager.query(`EXPLAIN ${HELD_PAYMENT_ORDERS_SQL}`);
        });
        expect(JSON.stringify(plan)).toContain('IDX_payment_held_placement');
    });
});
