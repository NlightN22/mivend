import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ContractConsumptionUnavailableError } from '@mivend/plugin-counterparty';
import { dropTestSchema } from 'shared';

import { TRUNCATE, ctx, startPartnerCreditHarness } from './partner-credit-harness';
import { approvalBodyViolations } from '../../request-contract/request-contract';
import type { PartnerCreditHarness } from './partner-credit-harness';

// Real Postgres: an equipment contract is told to the approver apart from the goods figures and changes none of them.
const REASON = 'The partner buys more every month and its payments are on time';
let h: PartnerCreditHarness;
let available = true;

beforeAll(async () => {
    h = await startPartnerCreditHarness('external_partner_credit_equipment');
    h.consumption.register({
        fetch: async (_c, requests) => {
            if (!available) throw new ContractConsumptionUnavailableError('down');
            return new Map(
                requests.map(r => [r.key, [{ currency: 'RUB', quantity: '1', amount: '2500.00' }]]),
            );
        },
    });
});
afterAll(async () => {
    await h.dataSource.destroy();
    await dropTestSchema(h.schema);
});

async function seed(): Promise<void> {
    const cp: number = (
        await h.dataSource.query(
            `INSERT INTO counterparty ("erpId", "legalName", "shortName", "isActive", "mainContractId") VALUES ('cp-1', 'Legal', 'Short', true, 'ct-main') RETURNING id`,
        )
    )[0].id;
    await h.dataSource.query(
        `INSERT INTO partner (uuid, number, name, status, "creditLimitAmount", "creditTermDays") VALUES (gen_random_uuid(), '7', 'Partner', 'active', '5000.00', 60)`,
    );
    await h.dataSource.query(
        `INSERT INTO partner_counterparty ("partnerId", "counterpartyId", "validFrom") VALUES (1, $1, '2026-01-01')`,
        [cp],
    );
    await h.dataSource.query(
        `INSERT INTO contract_type_setting (uuid, code, "nonCredit") VALUES (gen_random_uuid(), 'loan-equipment', true) ON CONFLICT (code) DO NOTHING`,
    );
    await h.dataSource.query(
        `INSERT INTO contract ("erpId", number, "counterpartyId", "organizationId", "priceTypeId", "creditLimit", "debtDaysLimit", currency, name, "contractKind", "contractType", "isActive", version)
         VALUES ('ct-main', 'ct-main', $1, 'org-1', 'pt-1', '1000', 30, 'RUB', 'main', 'k', 't', true, 1)`,
        [String(cp)],
    );
    await h.dataSource.query(
        `INSERT INTO contract (number, "counterpartyId", "organizationId", "priceTypeId", "creditLimit", "debtDaysLimit", currency, name, "contractKind", "contractType", "isActive", version,
            "brandManufacturerId", "validFrom", "validTo", "equipmentValueMinor", "equipmentWriteOffPercent")
         VALUES ('EQ-100', $1, 'org-1', 'pt-1', '90000', 1825, 'RUB', 'equipment', 'k', 'loan-equipment', true, 1,
            'brand-1', '2020-01-01', '2999-01-01', 1000000, 10)`,
        [String(cp)],
    );
}
beforeEach(async () => {
    await h.dataSource.query(TRUNCATE);
    h.actor.erpId = 'staff-1';
    h.actor.visible = true;
    available = true;
    await seed();
});

const body = async (): Promise<{
    partnerCreditChange: { justification: string; counterparties: Array<Record<string, unknown>> };
}> =>
    (
        await h.dataSource.query(
            `SELECT "requestBody" FROM external_partner_credit_approval_request ORDER BY id DESC LIMIT 1`,
        )
    )[0].requestBody;

describe('partner credit request with an equipment contract', () => {
    it('leads the justification with the equipment block and keeps the goods pool and term', async () => {
        await h.service.request(ctx, {
            partnerId: '1',
            requestedAmount: '6000',
            justification: REASON,
        } as never);
        const sent = await body();
        const text = sent.partnerCreditChange.justification;
        expect(text).toContain('ОБОРУДОВАНИЕ, отдельно от товарных лимитов (договор EQ-100)');
        expect(text).toContain('EQUIPMENT, apart from the goods limits (contract EQ-100)');
        expect(text).toContain('written off 250.00 RUB, remaining 9750.00 RUB');
        expect(text.endsWith(REASON)).toBe(true);
        expect(sent.partnerCreditChange.counterparties).toEqual([
            expect.objectContaining({ poolAmount: '1000.00', mainContractTermDays: 30 }),
        ]);
        expect(approvalBodyViolations(sent)).toEqual([]);
    });

    it('says the turnover is unavailable and still files the request', async () => {
        available = false;
        await h.service.request(ctx, {
            partnerId: '1',
            requestedAmount: '6000',
            justification: REASON,
        } as never);
        expect((await body()).partnerCreditChange.justification).toContain(
            'brand turnover unavailable',
        );
    });
});
