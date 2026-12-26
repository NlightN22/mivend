import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { dropTestSchema } from 'shared';

import { APPROVAL_ID, IDEMPOTENCY_KEY } from '../fixtures/approval-event';
import { TRUNCATE, ctx, resultFor, seedCustomer, startHarness } from './contract-limit-harness';
import type { LimitHarness } from './contract-limit-harness';

// Real Postgres: the unique open index, the counterparty lock and the request lock decide who wins when requests or results race.
const GOOD_REASON = 'A growing customer that now buys twice as much each month';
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
        justification: GOOD_REASON,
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
                customer: {
                    id: 'cp-1',
                    name: 'Short 1',
                    url: expect.stringMatching(/^https:\/\/manager\.example\.com\/customers\/\d+$/),
                },
                limitChanges: [
                    {
                        level: 'counterparty',
                        subjectId: 'cp-1',
                        url: expect.stringMatching(/\/customers\/\d+$/),
                        currentLimit: 1500,
                        requestedLimit: 1800,
                    },
                    {
                        level: 'contract',
                        subjectId: 'ct-second',
                        url: expect.stringMatching(/\/contracts\/\d+$/),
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
        await expect(
            h.service.request(ctx, input({ justification: 'Too short to say anything' })),
        ).rejects.toThrow(/40 to 4000 characters/);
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
            /exceed the partner amount by 200/,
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
            intendedCreditLimit: '800.00',
            intendedDebtDaysLimit: 20,
            intendedVersion: 2,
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
                intendedCreditLimit: null,
                intendedVersion: null,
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

describe('stale results', () => {
    const lineFor = (contractId: number, limit: string): never =>
        ({
            counterpartyId: String(ids.counterpartyId),
            justification: GOOD_REASON,
            lines: [{ contractId: String(contractId), requestedLimit: limit }],
        }) as never;
    const status = async (
        uuid: string,
    ): Promise<{
        status: string;
        statusReason: string | null;
        stale: { code: string; facts: Array<Record<string, unknown>> } | null;
    }> =>
        (
            await h.dataSource.query(
                `SELECT status, "statusReason", payload->'stale' AS stale FROM contract_limit_change_request WHERE uuid = $1`,
                [uuid],
            )
        )[0];
    const openTargets = async (): Promise<number> =>
        Number(
            (
                await h.dataSource.query(
                    `SELECT count(*) AS n FROM contract_limit_change_target WHERE open`,
                )
            )[0].n,
        );
    const partnerOf = async (amount: number, ...counterparties: number[]): Promise<void> => {
        await h.dataSource.query(
            `INSERT INTO partner (uuid, number, name, status, "creditLimitAmount") VALUES (gen_random_uuid(), '1', 'P', 'active', $1)`,
            [amount],
        );
        for (const id of counterparties) {
            await h.dataSource.query(
                `INSERT INTO partner_counterparty ("partnerId", "counterpartyId", "validFrom") VALUES (1, $1, '2026-01-01')`,
                [id],
            );
        }
    };
    const keys = new Map<string, { approvalId: string; key: string }>();
    const accept = async (uuid: string): Promise<void> => {
        const k = { approvalId: randomUUID(), key: randomUUID() };
        keys.set(uuid, k);
        await h.dataSource.query(
            `UPDATE external_contract_limit_approval_request SET status = 'accepted', "approvalId" = $1, "idempotencyKey" = $2 WHERE "documentUuid" = $3`,
            [k.approvalId, k.key, uuid],
        );
    };
    const res = (uuid: string): string =>
        resultFor(uuid, 'approved', {
            payload: { approvalId: keys.get(uuid)!.approvalId },
            causationId: keys.get(uuid)!.key,
        });
    const fileLine = async (contractId: number, limit: string): Promise<string> => {
        const saved = await h.service.request(ctx, lineFor(contractId, limit));
        await accept(saved.uuid);
        return saved.uuid;
    };

    it('two open requests on different contracts that together exceed the partner cap: the second goes stale', async () => {
        await partnerOf(2000, ids.counterpartyId);
        const first = await fileLine(ids.main, '1400');
        const second = await fileLine(ids.second, '700');
        expect(await h.results.tryHandle(ctx, res(first))).toBe('applied');
        const message = res(second);
        expect(await h.results.tryHandle(ctx, message)).toBe('stale');
        expect(await h.results.tryHandle(ctx, message)).toBe('duplicate');
        expect(await status(second)).toMatchObject({ status: 'stale' });
        expect((await status(second)).statusReason).toMatch(/exceed the partner amount by 100/);
        expect((await status(second)).stale).toEqual({
            code: 'CAP_EXCEEDED',
            facts: [{ contractName: null, figure: 'amount', capLevel: 'partner', exceededBy: 100 }],
        });
        expect(await contract(ids.second)).toMatchObject({ creditLimit: '500', version: 1 });
        expect(await contract(ids.main)).toMatchObject({ creditLimit: '1400.00' });
        expect(await openTargets()).toBe(0);
    });

    it('the second counterparty of one partner goes stale once the first used the cap', async () => {
        const other = await h.dataSource.query(
            `INSERT INTO counterparty ("erpId", "legalName", "shortName", "isActive", "mainContractId") VALUES ('cp-2', 'L', 'S', true, 'o-main') RETURNING id`,
        );
        const otherId = other[0].id;
        const otherContract = (
            await h.dataSource.query(
                `INSERT INTO contract ("erpId", number, "counterpartyId", "organizationId", "priceTypeId", "creditLimit", "debtDaysLimit", currency, name, "contractKind", "contractType", "isActive", version)
                 VALUES ('o-main', 'o-main', $1, 'org-1', 'pt-1', '300', 10, 'RUB', 'o', 'k', 't', true, 1) RETURNING id`,
                [String(otherId)],
            )
        )[0].id;
        await partnerOf(2000, ids.counterpartyId, otherId);
        const first = await fileLine(ids.main, '1200');
        const second = (
            await h.service.request(ctx, {
                counterpartyId: String(otherId),
                justification: GOOD_REASON,
                lines: [{ contractId: String(otherContract), requestedLimit: '300.5' }],
            } as never)
        ).uuid;
        await accept(second);
        expect(await h.results.tryHandle(ctx, res(first))).toBe('applied');
        expect(await h.results.tryHandle(ctx, res(second))).toBe('stale');
        expect((await status(second)).statusReason).toMatch(/partner amount by 0\.5/);
        expect((await status(second)).stale?.facts[0]).toMatchObject({ exceededBy: 0.5 });
    });

    it('applies nothing when the partner cap was lowered after the request', async () => {
        await partnerOf(5000, ids.counterpartyId);
        const uuid = await fileLine(ids.second, '800');
        await h.dataSource.query(`UPDATE partner SET "creditLimitAmount" = 1600`);
        expect(await h.results.tryHandle(ctx, res(uuid))).toBe('stale');
        expect(await contract(ids.second)).toMatchObject({ creditLimit: '500', version: 1 });
        expect(await amendments()).toHaveLength(0);
    });

    it('applies nothing when the ERP changed the current value, and a redelivery stays idempotent', async () => {
        const uuid = await fileLine(ids.second, '800');
        await h.dataSource.query(`UPDATE contract SET "creditLimit" = '900' WHERE id = $1`, [
            ids.second,
        ]);
        const message = res(uuid);
        expect(await h.results.tryHandle(ctx, message)).toBe('stale');
        expect(await h.results.tryHandle(ctx, message)).toBe('duplicate');
        expect((await status(uuid)).statusReason).toMatch(/changed since the request/);
        expect((await status(uuid)).stale).toMatchObject({
            code: 'BASELINE_CHANGED',
            facts: [{ figure: 'amount', contractNumber: expect.any(String) }],
        });
        expect(await contract(ids.second)).toMatchObject({ creditLimit: '900', version: 1 });
        expect(h.published).toHaveLength(0);
        expect(await openTargets()).toBe(0);
    });

    it('serializes two concurrent approvals of one partner: exactly one is applied', async () => {
        await partnerOf(2000, ids.counterpartyId);
        const first = await fileLine(ids.main, '1400');
        const second = await fileLine(ids.second, '700');
        const outcomes = await Promise.all([
            h.results.tryHandle(ctx, res(first)),
            h.results.tryHandle(ctx, res(second)),
        ]);
        expect([...outcomes].sort()).toEqual(['applied', 'stale']);
        expect(h.published).toHaveLength(1);
    });
});
