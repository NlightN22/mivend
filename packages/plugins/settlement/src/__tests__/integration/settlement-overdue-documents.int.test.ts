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
    h = await createHarness('settlement_overdue_docs');
    await h.dataSource.query(
        `ALTER TABLE "order" ADD COLUMN code varchar, ADD COLUMN "customFieldsCounterpartyid" varchar`,
    );
    await h.dataSource.query(
        `CREATE TABLE contract (id serial primary key, "contractType" varchar, "erpId" varchar, name varchar,
            "contractKind" varchar, "paymentDelayDays" int, "isCustomerContract" boolean,
            "controlledIndividually" boolean, "debtDaysLimit" int)`,
    );
    await h.dataSource.query(
        `CREATE TABLE counterparty (id int primary key, "paymentDelayDays" int)`,
    );
    shop = new SettlementShopService(h.connection);
});

afterAll(async () => {
    await h.dataSource.destroy();
    await dropTestSchema(h.schema);
});

beforeEach(async () => {
    await h.dataSource.query(
        'TRUNCATE settlement_document, settlement_balance, settlement_document_type, "order", contract, counterparty RESTART IDENTITY CASCADE',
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
    h.counterparties.set('cp-2', 2);
    h.contracts.set('ct-1', 1);
    await h.dataSource.query(
        `INSERT INTO contract ("erpId", name, "contractKind", "paymentDelayDays", "isCustomerContract")
         VALUES ('ct-1', 'Main', 'client', 10, true)`,
    );
    await h.dataSource.query(
        `INSERT INTO counterparty (id, "paymentDelayDays") VALUES (1, 10), (2, 10)`,
    );
});

const sale = async (
    cp: string,
    erpId: string,
    number: string,
    ageDays: number,
    amount: number,
): Promise<void> => {
    await h.documents.apply(
        ctx,
        documentInput(erpId, {
            number,
            date: daysAgo(ageDays),
            entries: [
                {
                    organizationErpId: 'org-1',
                    counterpartyErpId: cp,
                    contractErpId: 'ct-1',
                    currency: 'RUB',
                    amount,
                    dueDate: null,
                    orderLinks: [],
                },
            ],
        }),
    );
};

const balance = (cp: string, closing: number): Promise<unknown> =>
    h.balances.apply(ctx, {
        key: `org-1:${cp}:ct-1`,
        version: '2026-10-01T10:00:00Z',
        isDeleted: false,
        organizationErpId: 'org-1',
        counterpartyErpId: cp,
        contractErpId: 'ct-1',
        currency: 'RUB',
        openingDate: daysAgo(100),
        openingBalance: 0,
        closingBalance: closing,
    });

describe('overdueDocuments (real Postgres)', () => {
    it('lists the unpaid documents past their due date, oldest first, only for the own counterparty', async () => {
        await sale('cp-1', 'd-new', '2', 15, 300);
        await sale('cp-1', 'd-old', '1', 40, 500);
        await sale('cp-1', 'd-fresh', '3', 3, 200);
        await sale('cp-2', 'd-foreign', '9', 40, 700);
        await balance('cp-1', 1000);
        await balance('cp-2', 700);
        const docs = await shop.overdueDocuments(ctx, '1', 100);
        expect(docs.map(d => d.number)).toEqual(['1', '2']);
        expect(docs.map(d => d.openAmount)).toEqual([50000, 30000]);
        expect(docs[0]).toMatchObject({ currency: 'RUB' });
    });

    it('respects the bound', async () => {
        await sale('cp-1', 'a', '1', 40, 100);
        await sale('cp-1', 'b', '2', 39, 100);
        await sale('cp-1', 'c', '3', 38, 100);
        await balance('cp-1', 300);
        expect(await shop.overdueDocuments(ctx, '1', 2)).toHaveLength(2);
    });
});
