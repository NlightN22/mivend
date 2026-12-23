import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { dropTestSchema, withAggregateLock } from 'shared';

import { APPROVAL_ID, IDEMPOTENCY_KEY, approvalEvent } from '../fixtures/approval-event';
import { TRUNCATE, ctx, startPartnerCreditHarness } from './partner-credit-harness';
import { approvalBodyViolations } from '../../request-contract/request-contract';
import type { PartnerCreditHarness } from './partner-credit-harness';

// Real Postgres: the open-request index, the filing lock and the partner lock decide who wins when requests or results race.
const GOOD_REASON = 'The partner buys more every month and its payments are on time';
let h: PartnerCreditHarness;
let cp1 = 0;

beforeAll(async () => {
    h = await startPartnerCreditHarness('external_partner_credit_flow');
});

afterAll(async () => {
    await h.dataSource.destroy();
    await dropTestSchema(h.schema);
});

const PUBLIC = 'https://manager.example.com';

async function seed(amount: string | null, days: number | null): Promise<void> {
    cp1 = (
        await h.dataSource.query(
            `INSERT INTO counterparty ("erpId", "legalName", "shortName", "isActive", "mainContractId") VALUES ('cp-1', 'Legal', 'Short', true, 'ct-main') RETURNING id`,
        )
    )[0].id;
    await h.dataSource.query(
        `INSERT INTO partner (uuid, number, name, status, "creditLimitAmount", "creditTermDays") VALUES (gen_random_uuid(), '7', 'Partner', 'active', $1, $2)`,
        [amount, days],
    );
    await h.dataSource.query(
        `INSERT INTO partner_counterparty ("partnerId", "counterpartyId", "validFrom") VALUES (1, $1, '2026-01-01')`,
        [cp1],
    );
    await h.dataSource.query(
        `INSERT INTO contract ("erpId", number, "counterpartyId", "organizationId", "priceTypeId", "creditLimit", "debtDaysLimit", currency, name, "contractKind", "contractType", "isActive", version)
         VALUES ('ct-main', 'ct-main', $1, 'org-1', 'pt-1', '1000', 30, 'RUB', 'main', 'k', 't', true, 1)`,
        [String(cp1)],
    );
}

beforeEach(async () => {
    await h.dataSource.query(TRUNCATE);
    h.actor.erpId = 'staff-1';
    h.actor.visible = true;
    await seed('5000.00', 60);
});

const input = (over: Record<string, unknown> = {}): never =>
    ({ partnerId: '1', requestedAmount: '6000', justification: GOOD_REASON, ...over }) as never;
const outbox = (): Promise<Array<{ status: string; requestBody: Record<string, unknown> }>> =>
    h.dataSource.query(
        `SELECT status, "requestBody" FROM external_partner_credit_approval_request ORDER BY id`,
    );
const partner = async (): Promise<{
    creditLimitAmount: string | null;
    creditTermDays: number | null;
}> => (await h.dataSource.query(`SELECT * FROM partner WHERE id = 1`))[0];
const logRows = (): Promise<Array<Record<string, unknown>>> =>
    h.dataSource.query(`SELECT * FROM partner_structure_log WHERE operation = 'credit-change'`);
const row = async (uuid: string): Promise<Record<string, unknown>> =>
    (
        await h.dataSource.query(
            `SELECT status, "statusReason", payload->'stale' AS stale FROM partner_credit_change_request WHERE uuid = $1`,
            [uuid],
        )
    )[0];

const keys = new Map<string, { approvalId: string; key: string }>();
async function accept(uuid: string): Promise<void> {
    const k = { approvalId: randomUUID(), key: randomUUID() };
    keys.set(uuid, k);
    await h.dataSource.query(
        `UPDATE external_partner_credit_approval_request SET status = 'accepted', "approvalId" = $1, "idempotencyKey" = $2 WHERE "documentUuid" = $3`,
        [k.approvalId, k.key, uuid],
    );
}
async function file(over: Record<string, unknown> = {}): Promise<string> {
    const saved = await h.service.request(ctx, input(over));
    await accept(saved.uuid);
    return saved.uuid;
}
const resultFor = (
    uuid: string,
    outcome: 'approved' | 'rejected' | 'returned' | 'cancelled' = 'approved',
    over = {},
): string =>
    JSON.stringify(
        approvalEvent({
            entityId: uuid,
            payload: { outcome, approvalId: keys.get(uuid)?.approvalId ?? APPROVAL_ID },
            causationId: keys.get(uuid)?.key ?? IDEMPOTENCY_KEY,
            ...over,
        }),
    );

describe('filing a partner credit change', () => {
    it('writes the request and one outbox row atomically, with no approver named', async () => {
        const saved = await h.service.request(ctx, input({ requestedTermDays: 90 }));
        expect(saved).toMatchObject({ status: 'submitted', version: 1, partnerId: 1 });
        expect(saved.number).toMatch(/^100\d{7}$/);
        const rows = await outbox();
        expect(rows).toHaveLength(1);
        expect(rows[0].requestBody).toEqual({
            source: 'mivend',
            approvalType: 'partner.credit-change',
            documentId: saved.uuid,
            documentNumber: saved.number,
            documentVersion: 1,
            initiator: { system: 'erp', id: 'staff-1' },
            currency: 'RUB',
            links: expect.arrayContaining([
                { kind: 'partner', url: `${PUBLIC}/partners/1` },
                { kind: 'document', url: `${PUBLIC}/partners/1?tab=finance` },
            ]),
            partnerCreditChange: {
                partner: {
                    id: expect.any(String),
                    number: '7',
                    name: 'Partner',
                    url: `${PUBLIC}/partners/1`,
                },
                creditLimit: { current: '5000.00', requested: '6000.00' },
                termDays: { current: 60, requested: 90 },
                counterparties: [
                    {
                        id: 'cp-1',
                        name: 'Short',
                        poolAmount: '1000.00',
                        mainContractTermDays: 30,
                        url: `${PUBLIC}/customers/${cp1}`,
                        mainContractUrl: expect.stringMatching(
                            new RegExp(`^${PUBLIC}/contracts/\\d+$`),
                        ),
                    },
                ],
                counterpartiesTotal: 1,
                justification: GOOD_REASON,
            },
        });
        expect(approvalBodyViolations(rows[0].requestBody)).toEqual([]);
        expect(await partner()).toMatchObject({ creditLimitAmount: '5000.00', creditTermDays: 60 });
    });

    it('repeating the enqueue of one version leaves one outbox row', async () => {
        const saved = await h.service.request(ctx, input());
        await h.requests.enqueue(ctx, Number(saved.id));
        expect(await outbox()).toHaveLength(1);
    });

    it('sends a first figure with the current one as 0', async () => {
        await h.dataSource.query(TRUNCATE);
        await seed(null, null);
        await h.service.request(ctx, input({ requestedAmount: '1000', requestedTermDays: 30 }));
        expect((await outbox())[0].requestBody).toMatchObject({
            partnerCreditChange: {
                creditLimit: { current: '0.00', requested: '1000.00' },
                termDays: { current: 0, requested: 30 },
            },
        });
        expect(approvalBodyViolations((await outbox())[0].requestBody)).toEqual([]);
    });

    it('allows one open request per partner, also under concurrency', async () => {
        const settled = await Promise.allSettled([
            h.service.request(ctx, input()),
            h.service.request(ctx, input({ requestedAmount: '7000' })),
        ]);
        expect(settled.filter(s => s.status === 'fulfilled')).toHaveLength(1);
        expect(await outbox()).toHaveLength(1);
        await expect(h.service.request(ctx, input())).rejects.toThrow(/already open/);
    });

    it('refuses without a justification, an ERP id or a visible partner, and changes nothing', async () => {
        await expect(h.service.request(ctx, input({ justification: 'Too short' }))).rejects.toThrow(
            /40 to 4000/,
        );
        h.actor.erpId = null;
        await expect(h.service.request(ctx, input())).rejects.toThrow(/ERP id/);
        h.actor.erpId = 'staff-1';
        h.actor.visible = false;
        await expect(h.service.request(ctx, input())).rejects.toThrow(/not-found/);
        h.actor.visible = true;
        await expect(h.service.request(ctx, input({ requestedAmount: '5000' }))).rejects.toThrow(
            /changes nothing/,
        );
        expect(await outbox()).toHaveLength(0);
    });

    it('refuses an amount below the sum of the pools and says by how much', async () => {
        await expect(h.service.request(ctx, input({ requestedAmount: '800' }))).rejects.toThrow(
            /by 200/,
        );
        const preview = await h.service.preview(ctx, input({ requestedAmount: '800' }));
        expect(preview.violations[0]).toMatchObject({
            code: 'PARTNER_AMOUNT_BELOW_POOLS',
            exceededBy: 200,
        });
        await expect(
            h.service.request(ctx, input({ requestedAmount: null, requestedTermDays: 20 })),
        ).rejects.toThrow(/by 10 days/);
        expect(await outbox()).toHaveLength(0);
    });

    it('refuses a retired partner', async () => {
        await h.dataSource.query(`UPDATE partner SET status = 'inactive'`);
        await expect(h.service.request(ctx, input())).rejects.toThrow(/not active/);
    });
});

describe('applying the result', () => {
    it('applies approved figures once, with one structure log row', async () => {
        const uuid = await file({ requestedTermDays: 90 });
        const message = resultFor(uuid);
        expect(await h.results.tryHandle(ctx, message)).toBe('applied');
        expect(await h.results.tryHandle(ctx, message)).toBe('duplicate');
        expect(await partner()).toMatchObject({ creditLimitAmount: '6000.00', creditTermDays: 90 });
        const log = await logRows();
        expect(log).toHaveLength(1);
        expect(log[0]).toMatchObject({ partnerIds: [1], counterpartyIds: [] });
        expect((await row(uuid)).status).toBe('approved');
        await expect(
            h.service.request(ctx, input({ requestedAmount: '6500' })),
        ).resolves.toBeDefined();
    });

    it.each(['rejected', 'returned', 'cancelled'] as const)(
        'changes nothing on %s',
        async outcome => {
            const uuid = await file();
            expect(await h.results.tryHandle(ctx, resultFor(uuid, outcome))).toBe('applied');
            expect(await partner()).toMatchObject({
                creditLimitAmount: '5000.00',
                creditTermDays: 60,
            });
            expect(await logRows()).toHaveLength(0);
            expect((await row(uuid)).status).toBe(outcome);
            await expect(h.service.request(ctx, input())).resolves.toBeDefined();
        },
    );

    it('stores a result for another version as stale and changes nothing', async () => {
        const uuid = await file();
        expect(
            await h.results.tryHandle(ctx, resultFor(uuid, 'approved', { entityVersion: 2 })),
        ).toBe('stale');
        expect(await partner()).toMatchObject({ creditLimitAmount: '5000.00' });
    });

    it('goes stale when the stored figure changed since the request (credit init or ERP), and a redelivery stays idempotent', async () => {
        const uuid = await file();
        await h.dataSource.query(`UPDATE partner SET "creditLimitAmount" = 5500`);
        const message = resultFor(uuid);
        expect(await h.results.tryHandle(ctx, message)).toBe('stale');
        expect(await h.results.tryHandle(ctx, message)).toBe('duplicate');
        expect(await row(uuid)).toMatchObject({
            status: 'stale',
            stale: { code: 'BASELINE_CHANGED', facts: [{ figure: 'amount' }] },
        });
        expect(await partner()).toMatchObject({ creditLimitAmount: '5500.00' });
        expect(await logRows()).toHaveLength(0);
    });

    it('an amount-only request keeps a term another writer set between filing and approval', async () => {
        await h.dataSource.query(TRUNCATE);
        await seed('5000.00', null);
        const uuid = await file({ requestedAmount: '6000' });
        await h.dataSource.query(`UPDATE partner SET "creditTermDays" = 45`);
        expect(await h.results.tryHandle(ctx, resultFor(uuid))).toBe('applied');
        expect(await partner()).toMatchObject({ creditLimitAmount: '6000.00', creditTermDays: 45 });
    });

    it('a term-only request keeps an amount another writer set between filing and approval', async () => {
        const uuid = await file({ requestedAmount: null, requestedTermDays: 90 });
        await h.dataSource.query(`UPDATE partner SET "creditLimitAmount" = 5500`);
        expect(await h.results.tryHandle(ctx, resultFor(uuid))).toBe('applied');
        expect(await partner()).toMatchObject({ creditLimitAmount: '5500.00', creditTermDays: 90 });
    });

    it('goes stale when the partner was retired after the request', async () => {
        const uuid = await file();
        await h.dataSource.query(`UPDATE partner SET status = 'inactive'`);
        expect(await h.results.tryHandle(ctx, resultFor(uuid))).toBe('stale');
        expect(await row(uuid)).toMatchObject({ stale: { code: 'PARTNER_RETIRED' } });
    });

    it('goes stale when counterparty limits grew past the new amount before the result', async () => {
        const uuid = await file({ requestedAmount: '1200' });
        await h.dataSource.query(`UPDATE contract SET "creditLimit" = '1500'`);
        expect(await h.results.tryHandle(ctx, resultFor(uuid))).toBe('stale');
        expect(await row(uuid)).toMatchObject({
            stale: {
                code: 'CAP_EXCEEDED',
                facts: [{ figure: 'amount', capLevel: 'counterparty', exceededBy: 300 }],
            },
        });
        expect(await partner()).toMatchObject({ creditLimitAmount: '5000.00' });
    });

    it('concurrent writer: an apply waiting on the partner lock judges the pools the other writer committed', async () => {
        const uuid = await file({ requestedAmount: '1200' });
        let applied: Promise<string | null> | undefined;
        await withAggregateLock(h.connection, ctx, `contract-limit-partner:1`, async tx => {
            applied = h.results.tryHandle(ctx, resultFor(uuid)) as Promise<string | null>;
            await new Promise(r => setTimeout(r, 400));
            await h.dataSource.query(`UPDATE contract SET "creditLimit" = '1500'`);
            void tx;
        });
        expect(await applied).toBe('stale');
        expect(await partner()).toMatchObject({ creditLimitAmount: '5000.00' });
    });
});

describe('the approvals service answers', () => {
    it('an unknown kind (400) returns the request to its author with the service error', async () => {
        const saved = await h.service.request(ctx, input());
        h.answer.status = 400;
        h.answer.body = { message: 'unknown approval type partner.credit-change' };
        expect(await h.sender.processDue()).toEqual({ claimed: 1 });
        const [r] = await h.dataSource.query(
            `SELECT status, "statusReason" FROM partner_credit_change_request WHERE uuid = $1`,
            [saved.uuid],
        );
        expect(r.status).toBe('returned');
        expect(r.statusReason).toBeTruthy();
        expect(await partner()).toMatchObject({ creditLimitAmount: '5000.00' });
        h.answer.status = 201;
    });

    it('a not-required answer (201 with no completed event) is applied by the sender path', async () => {
        const saved = await h.service.request(ctx, input());
        h.answer.status = 201;
        h.answer.body = { approvalId: randomUUID(), state: 'not-required', creditLevel: 1 };
        await h.sender.processDue();
        const [r] = await h.dataSource.query(
            `SELECT status FROM partner_credit_change_request WHERE uuid = $1`,
            [saved.uuid],
        );
        expect(r.status).toBe('approved');
        expect(await partner()).toMatchObject({ creditLimitAmount: '6000.00' });
    });
});
