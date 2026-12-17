import { dropTestSchema } from 'shared';
import { afterAll, beforeAll, beforeEach } from 'vitest';

import { TRUNCATE, ctx, startPartnerCreditHarness } from './partner-credit-harness';
import type { PartnerCreditHarness } from './partner-credit-harness';

export { ctx };
export const REASON = 'The partner buys more every month and its payments are on time';
let current: PartnerCreditHarness;
export const h = new Proxy({} as PartnerCreditHarness, {
    get: (_target, key) => (current as never)[key],
});

// Registers the schema lifecycle and the seed in the calling test file.
export function useLevelsHarness(name: string): void {
    beforeAll(async () => {
        current = await startPartnerCreditHarness(name);
    });
    afterAll(async () => {
        await h.dataSource.destroy();
        await dropTestSchema(h.schema);
    });
    beforeEach(seed);
}

interface OutboxBody {
    partnerCreditChange: {
        creditLimit: unknown;
        counterpartyLines: unknown[];
        contractLines: Array<Record<string, unknown>>;
    };
}

export const sql = <T = Record<string, unknown>>(
    text: string,
    params: unknown[] = [],
): Promise<T[]> => h.dataSource.query(text, params);

async function seedContract(
    erpId: string,
    counterpartyId: number,
    limit: string,
    days: number,
): Promise<void> {
    await sql(
        `INSERT INTO contract ("erpId", number, "counterpartyId", "organizationId", "priceTypeId", "creditLimit", "debtDaysLimit", currency, name, "contractKind", "contractType", "isActive", version)
         VALUES ($1, $1, $2, 'org-1', 'pt-1', $3, $4, 'RUB', $1, 'k', 't', true, 1)`,
        [erpId, String(counterpartyId), limit, days],
    );
}

export const lines = (...l: Array<Record<string, unknown>>): never => l as never;
export const input = (over: Record<string, unknown> = {}): never =>
    ({
        partnerId: '1',
        justification: REASON,
        contractLines: [{ contractId: '1', requestedLimit: '1200', requestedTermDays: 45 }],
        ...over,
    }) as never;
export const codeOf = async (promise: Promise<unknown>): Promise<string | undefined> => {
    try {
        await promise;
    } catch (e) {
        return (e as { extensions?: { code?: string } }).extensions?.code ?? String(e);
    }
};
export const outbox = (): Promise<Array<{ requestBody: OutboxBody }>> =>
    sql(`SELECT "requestBody" FROM external_partner_credit_approval_request ORDER BY id`);
export const requests = (): Promise<Array<{ status: string }>> =>
    sql(`SELECT status FROM partner_credit_change_request`);
export const contractRow = async (
    id: number,
): Promise<{ creditLimit: string; debtDaysLimit: number; version: number }> =>
    (
        await sql(`SELECT "creditLimit", "debtDaysLimit", version FROM contract WHERE id = $1`, [
            id,
        ])
    )[0] as never;
export const partnerRow = async (): Promise<{
    creditLimitAmount: string;
    creditTermDays: number;
}> => (await sql(`SELECT * FROM partner WHERE id = 1`))[0] as never;
export const decide = (
    requestId: number,
): ReturnType<PartnerCreditHarness['apply']['applyDecision']> =>
    h.apply.applyDecision(ctx, { requestId, version: 1, outcome: 'approved', comment: null });

// Contract ids: 1 cp-1 main, 2 cp-1 extra, 3 cp-2 main, 4 belongs to the other partner.
async function seed(): Promise<void> {
    await sql(TRUNCATE);
    await sql(`DROP TRIGGER IF EXISTS fail_contract_2 ON contract`);
    h.actor.erpId = 'staff-1';
    h.actor.visible = true;
    h.hidden.clear();
    h.published.length = 0;
    const cp = async (erpId: string, main: string): Promise<number> =>
        (
            await sql<{ id: number }>(
                `INSERT INTO counterparty ("erpId", "legalName", "shortName", "isActive", "mainContractId") VALUES ($1, 'Legal', $1, true, $2) RETURNING id`,
                [erpId, main],
            )
        )[0].id;
    const [c1, c2, c3] = [
        await cp('cp-1', 'k-main'),
        await cp('cp-2', 'k-2'),
        await cp('cp-3', 'k-3'),
    ];
    await sql(
        `INSERT INTO partner (uuid, number, name, status, "creditLimitAmount", "creditTermDays") VALUES (gen_random_uuid(), '7', 'Partner', 'active', '10000.00', 90), (gen_random_uuid(), '8', 'Other', 'active', '9000.00', 90)`,
    );
    await sql(
        `INSERT INTO partner_counterparty ("partnerId", "counterpartyId", "validFrom") VALUES (1, $1, '2026-01-01'), (1, $2, '2026-01-01'), (2, $3, '2026-01-01')`,
        [c1, c2, c3],
    );
    await seedContract('k-main', c1, '1000', 30);
    await seedContract('k-extra', c1, '500', 20);
    await seedContract('k-2', c2, '2000', 40);
    await seedContract('k-3', c3, '700', 10);
}
