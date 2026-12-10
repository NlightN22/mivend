import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { dropTestSchema } from 'shared';

import { APPROVAL_ID, IDEMPOTENCY_KEY } from '../fixtures/approval-event';
import { TRUNCATE, ctx, resultFor, seedCustomer, startHarness } from './contract-limit-harness';
import type { LimitHarness } from './contract-limit-harness';

// Real Postgres: the unique open index, the counterparty lock and the request lock decide who wins when requests or results race.
let h: LimitHarness;
let ids: { counterpartyId: number; main: number; second: number };

beforeAll(async () => {
    h = await startHarness('external_contract_limit_flow');
});

afterAll(async () => {
    await h.dataSource.destroy();
    await dropTestSchema(h.schema);
});

beforeEach(async () => {
    await h.dataSource.query(TRUNCATE);
    ids = await seedCustomer(h.dataSource);
    h.actor.erpId = 'staff-1';
    h.actor.writable = true;
    h.published.length = 0;
});

const input = (over: Record<string, unknown> = {}): never =>
    ({
        counterpartyId: String(ids.counterpartyId),
        justification: 'A growing customer',
        lines: [{ contractId: String(ids.second), requestedLimit: '800', requestedDebtDays: 20 }],
        ...over,
    }) as never;
const outbox = (): Promise<Array<{ status: string; requestBody: Record<string, unknown> }>> =>
    h.dataSource.query(
        `SELECT status, "requestBody" FROM external_contract_limit_approval_request ORDER BY id`,
    );
const contract = async (id: number): Promise<Record<string, unknown>> =>
    (await h.dataSource.query(`SELECT * FROM contract WHERE id = $1`, [id]))[0];
const amendments = (): Promise<Array<Record<string, unknown>>> =>
    h.dataSource.query(`SELECT * FROM contract_amendment ORDER BY id`);

async function file(over: Record<string, unknown> = {}): Promise<string> {
    const saved = await h.service.request(ctx, input(over));
    await h.dataSource.query(
        `UPDATE external_contract_limit_approval_request SET status = 'accepted', "approvalId" = $1, "idempotencyKey" = $2`,
        [APPROVAL_ID, IDEMPOTENCY_KEY],
    );
    return saved.uuid;
}

describe('filing a limit change', () => {
    it('writes the request, its targets and one outbox row atomically', async () => {
        const saved = await h.service.request(ctx, input());
        expect(saved).toMatchObject({ status: 'submitted', version: 1 });
        expect(saved.number).toMatch(/^100\d{7}$/);
        const rows = await outbox();
        expect(rows).toHaveLength(1);
        expect(rows[0].requestBody).toMatchObject({
            approvalType: 'contract.credit-change',
            documentId: saved.uuid,
            currency: 'RUB',
            initiator: { system: 'erp', id: 'staff-1' },
            contractCreditChange: {
                customer: { id: 'cp-1', name: 'Short 1' },
                limitChanges: [
                    {
                        level: 'counterparty',
                        subjectId: 'cp-1',
                        currentLimit: 1500,
                        requestedLimit: 1800,
                    },
                    {
                        level: 'contract',
                        subjectId: 'ct-second',
                        requestedLimit: 800,
                        requestedDebtDays: 20,
                    },
                ],
            },
        });
        expect(await contract(ids.second)).toMatchObject({ creditLimit: '500', version: 1 });
    });

    it('allows one open request per contract, also under concurrency', async () => {
        const settled = await Promise.allSettled([
            h.service.request(ctx, input()),
            h.service.request(ctx, input()),
        ]);
        expect(settled.filter(s => s.status === 'fulfilled')).toHaveLength(1);
        expect(await outbox()).toHaveLength(1);
        await expect(h.service.request(ctx, input())).rejects.toThrow(/already open/);
    });

    it('refuses without a justification, an ERP id, scope, or a change', async () => {
        await expect(h.service.request(ctx, input({ justification: ' ' }))).rejects.toThrow(
            /justification/,
        );
        h.actor.erpId = null;
        await expect(h.service.request(ctx, input())).rejects.toThrow(/ERP id/);
        h.actor.erpId = 'staff-1';
        h.actor.writable = false;
        await expect(h.service.request(ctx, input())).rejects.toThrow();
        h.actor.writable = true;
        await expect(
            h.service.request(
                ctx,
                input({ lines: [{ contractId: String(ids.second), requestedLimit: '500' }] }),
            ),
        ).rejects.toThrow(/changes nothing/);
        expect(await outbox()).toHaveLength(0);
    });

    it('refuses a request that breaks the partner cap and says by how much', async () => {
        await h.dataSource.query(
            `INSERT INTO partner (uuid, number, name, status, "creditLimitAmount") VALUES (gen_random_uuid(), '1', 'Partner', 'active', 1600)`,
        );
        await h.dataSource.query(
            `INSERT INTO partner_counterparty ("partnerId", "counterpartyId", "validFrom") VALUES (1, ${ids.counterpartyId}, '2026-01-01')`,
        );
        await expect(h.service.request(ctx, input())).rejects.toThrow(
            /above the partner amount 1600 by 200/,
        );
        const preview = await h.service.preview(ctx, input());
        expect(preview.violations[0]).toMatchObject({
            code: 'PARTNER_AMOUNT_EXCEEDED',
            exceededBy: 200,
        });
        expect(await outbox()).toHaveLength(0);
    });
});

describe('applying the result', () => {
    it('applies approved limits under the contract lock with an amendment, once', async () => {
        const uuid = await file();
        const message = resultFor(uuid, 'approved');
        expect(await h.results.tryHandle(ctx, message)).toBe('applied');
        expect(await h.results.tryHandle(ctx, message)).toBe('duplicate');
        expect(await contract(ids.second)).toMatchObject({
            creditLimit: '800.00',
            debtDaysLimit: 20,
            version: 2,
            creditChangeVersion: 2,
        });
        expect(await contract(ids.main)).toMatchObject({ creditLimit: '1000', version: 1 });
        expect(await amendments()).toMatchObject([
            {
                type: 'limit-change',
                beforeValues: { creditLimit: '500', debtDaysLimit: 14 },
                afterValues: { creditLimit: '800.00', debtDaysLimit: 20 },
            },
        ]);
        expect(h.published).toHaveLength(1);
        await expect(
            h.service.request(
                ctx,
                input({ lines: [{ contractId: String(ids.second), requestedLimit: '900' }] }),
            ),
        ).resolves.toBeDefined();
    });

    it.each(['rejected', 'returned', 'cancelled'] as const)(
        'changes nothing on %s',
        async outcome => {
            const uuid = await file();
            expect(await h.results.tryHandle(ctx, resultFor(uuid, outcome))).toBe('applied');
            expect(await contract(ids.second)).toMatchObject({
                creditLimit: '500',
                version: 1,
                creditChangeVersion: null,
            });
            expect(await amendments()).toHaveLength(0);
            expect(h.published).toHaveLength(0);
            const [row] = await h.dataSource.query(
                `SELECT status FROM contract_limit_change_request`,
            );
            expect(row.status).toBe(outcome);
            await expect(h.service.request(ctx, input())).resolves.toBeDefined();
        },
    );

    it('stores a result for another version as stale and changes nothing', async () => {
        const uuid = await file();
        expect(
            await h.results.tryHandle(ctx, resultFor(uuid, 'approved', { entityVersion: 2 })),
        ).toBe('stale');
        expect(await contract(ids.second)).toMatchObject({ creditLimit: '500', version: 1 });
    });
});
