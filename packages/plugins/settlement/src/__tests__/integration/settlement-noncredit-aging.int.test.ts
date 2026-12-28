import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { dropTestSchema } from 'shared';

import { SettlementShopService } from '../../settlement-shop.service';
import { createHarness, ctx, documentInput } from './settlement-harness';
import type { Harness } from './settlement-harness';

let h: Harness;
let shop: SettlementShopService;

const DAY = 86_400_000;
const daysAgo = (n: number): Date => new Date(Date.now() - n * DAY);

beforeAll(async () => {
    h = await createHarness('settlement_noncredit_aging');
    await h.dataSource.query(
        `ALTER TABLE "order" ADD COLUMN code varchar, ADD COLUMN "customFieldsCounterpartyid" varchar`,
    );
    await h.dataSource.query(
        `CREATE TABLE contract (id serial primary key, "erpId" varchar, name varchar, "contractType" varchar,
            "isCustomerContract" boolean, "controlledIndividually" boolean, "debtDaysLimit" int)`,
    );
    await h.dataSource.query(
        `CREATE TABLE counterparty (id int primary key, "paymentDelayDays" int)`,
    );
    await h.dataSource.query(
        `CREATE TABLE organization_requisites (id serial primary key, "erpId" varchar, "legalName" varchar)`,
    );
    shop = new SettlementShopService(h.connection);
});

afterAll(async () => {
    await h.dataSource.destroy();
    await dropTestSchema(h.schema);
});

beforeEach(async () => {
    await h.dataSource.query(
        'TRUNCATE settlement_document, settlement_balance, settlement_document_type, "order", contract, counterparty, contract_type_setting RESTART IDENTITY CASCADE',
    );
    await h.types.apply(ctx, {
        documentType: 'Sale',
        version: '2026-10-01T10:00:00Z',
        isDeleted: false,
        label: 'Sale',
        category: 'sale',
        customerVisible: true,
        sortOrder: null,
    });
    h.counterparties.clear();
    h.contracts.clear();
    h.counterparties.set('cp-1', 1);
    h.contracts.set('ct-credit', 1);
    h.contracts.set('ct-equip', 2);
    await h.dataSource.query(
        `INSERT INTO contract ("erpId", name, "contractType", "isCustomerContract")
         VALUES ('ct-credit', 'Credit', 'Sale', true), ('ct-equip', 'Equipment', 'Equipment', true)`,
    );
    await h.dataSource.query(`INSERT INTO counterparty (id, "paymentDelayDays") VALUES (1, 100)`);
    await h.dataSource.query(`INSERT INTO contract_type_setting VALUES ('Equipment', true)`);
});

const sale = (
    contract: string,
    erpId: string,
    ageDays: number,
    amount: number,
    dueDate: Date | null,
) =>
    h.documents.apply(
        ctx,
        documentInput(erpId, {
            number: erpId,
            date: daysAgo(ageDays),
            entries: [
                {
                    organizationErpId: 'org-1',
                    counterpartyErpId: 'cp-1',
                    contractErpId: contract,
                    currency: 'RUB',
                    amount,
                    dueDate,
                    orderLinks: [],
                },
            ],
        }),
    );

const balance = (contract: string, opening: number, closing: number) =>
    h.balances.apply(ctx, {
        key: `org-1:cp-1:${contract}`,
        version: '2026-10-01T10:00:00Z',
        isDeleted: false,
        organizationErpId: 'org-1',
        counterpartyErpId: 'cp-1',
        contractErpId: contract,
        currency: 'RUB',
        openingDate: daysAgo(300),
        openingBalance: opening,
        closingBalance: closing,
    });

describe('aging of a non-credit contract (real Postgres)', () => {
    it('takes no counterparty term: nothing overdue, the debt stays in the balance', async () => {
        await sale('ct-credit', 'c1', 200, 300, null);
        await sale('ct-equip', 'e1', 218, 500, null);
        await balance('ct-credit', 0, 300);
        await balance('ct-equip', 0, 500);
        const docs = await shop.overdueDocuments(ctx, '1', 100);
        expect(docs.map(d => d.number)).toEqual(['c1']);
        const cards = await shop.balanceCards(ctx, '1');
        const equip = cards.find(c => c.contractName === 'Equipment');
        expect(equip).toMatchObject({ currentBalance: 50000, overdue: 0 });
    });

    it('ages by its own due date when the entry has one', async () => {
        await sale('ct-equip', 'e2', 50, 500, daysAgo(10));
        await balance('ct-equip', 0, 500);
        const docs = await shop.overdueDocuments(ctx, '1', 100);
        expect(docs.map(d => d.number)).toEqual(['e2']);
    });

    it('does not age an opening balance, while a credit contract opening balance is overdue', async () => {
        await balance('ct-equip', 700, 700);
        await balance('ct-credit', 400, 400);
        const cards = await shop.balanceCards(ctx, '1');
        expect(cards.find(c => c.contractName === 'Equipment')).toMatchObject({ overdue: 0 });
        expect(cards.find(c => c.contractName === 'Credit')).toMatchObject({ overdue: 40000 });
    });

    it('names the term used per contract, marks an individual one, and filters documents by contract', async () => {
        await h.dataSource.query(
            `UPDATE contract SET "controlledIndividually" = true, "debtDaysLimit" = 20 WHERE name = 'Equipment'`,
        );
        await sale('ct-credit', 'c2', 200, 300, null);
        await sale('ct-equip', 'e3', 50, 500, daysAgo(10));
        await balance('ct-credit', 0, 300);
        await balance('ct-equip', 0, 500);
        const cards = await shop.balanceCards(ctx, '1');
        expect(cards.find(c => c.contractName === 'Credit')).toMatchObject({
            termDays: 100,
            individualTerm: false,
        });
        expect(cards.find(c => c.contractName === 'Equipment')).toMatchObject({
            individualTerm: true,
        });
        const credit = cards.find(c => c.contractName === 'Credit')!.contractId!;
        const onlyCredit = await shop.overdueDocuments(ctx, '1', 100, credit);
        expect(onlyCredit.map(d => d.number)).toEqual(['c2']);
        expect(await shop.overdueDocuments(ctx, '1', 100, '999')).toEqual([]);
    });
});
