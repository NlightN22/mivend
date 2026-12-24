import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { dropTestSchema } from 'shared';

import { RebatePaymentsAdapter } from '../../rebate-payments.adapter';
import { createHarness, ctx, documentInput } from './settlement-harness';
import type { Harness } from './settlement-harness';

let h: Harness;
let payments: RebatePaymentsAdapter;

const PARTNER = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const DAY = 86_400_000;
const daysAgo = (n: number): Date => new Date(Date.now() - n * DAY);

beforeAll(async () => {
    h = await createHarness('settlement_rebate_payments');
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
    await h.dataSource.query(`CREATE TABLE partner (id serial primary key, uuid uuid)`);
    await h.dataSource.query(
        `CREATE TABLE partner_counterparty (id serial primary key, "partnerId" int, "counterpartyId" int)`,
    );
    payments = new RebatePaymentsAdapter(h.connection, {} as never);
});

afterAll(async () => {
    await h.dataSource.destroy();
    await dropTestSchema(h.schema);
});

beforeEach(async () => {
    await h.dataSource.query(
        'TRUNCATE partner, partner_counterparty, settlement_document, settlement_balance, settlement_document_type, "order", contract, counterparty RESTART IDENTITY CASCADE',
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
    await h.types.apply(ctx, {
        documentType: 'Payment',
        version: '2026-10-01T10:00:00Z',
        isDeleted: false,
        label: 'Payment',
        category: 'payment',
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
    await h.dataSource.query(`INSERT INTO partner (uuid) VALUES ('${PARTNER}'), ('${OTHER}')`);
    await h.dataSource.query(
        `INSERT INTO partner_counterparty ("partnerId", "counterpartyId") VALUES (1, 1), (2, 2)`,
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

const linkedEntry = async (
    erpId: string,
    ageDays: number,
    amount: number,
    orderLinks: Array<{ orderErpId: string; amount: number }>,
    documentType = amount < 0 ? 'Payment' : 'Sale',
): Promise<void> => {
    await h.documents.apply(
        ctx,
        documentInput(erpId, {
            number: erpId,
            documentType,
            documentTypeLabel: documentType,
            date: daysAgo(ageDays),
            entries: [
                {
                    organizationErpId: 'org-1',
                    counterpartyErpId: 'cp-1',
                    contractErpId: 'ct-1',
                    currency: 'RUB',
                    amount,
                    dueDate: null,
                    orderLinks: orderLinks.map(l => ({ ...l, orderUuid: null })),
                },
            ],
        }),
    );
};

const pay = (cp: string, erpId: string, amount: number): Promise<void> =>
    sale(cp, erpId, erpId, 1, -amount);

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

describe('RebatePaymentsAdapter (real Postgres)', () => {
    it('closes the oldest sale first: a sale is paid per sale, not per order', async () => {
        await sale('cp-1', 'd-old', '1', 40, 500);
        await sale('cp-1', 'd-mid', '2', 30, 300);
        await sale('cp-1', 'd-new', '3', 5, 200);
        await pay('cp-1', 'pay-1', 650);
        await balance('cp-1', 350);
        const shares = await payments.paidShares(ctx, PARTNER, [
            'd-old',
            'd-mid',
            'd-new',
            'unknown',
        ]);
        expect([...shares].sort()).toEqual(
            [
                ['d-mid', 0.5],
                ['d-new', 0],
                ['d-old', 1],
            ].sort(),
        );
    });

    it('never shows the sales of another partner', async () => {
        await sale('cp-2', 'd-foreign', '9', 40, 700);
        await pay('cp-2', 'pay-2', 700);
        await balance('cp-2', 0);
        expect((await payments.paidShares(ctx, PARTNER, ['d-foreign'])).size).toBe(0);
        expect((await payments.paidShares(ctx, OTHER, ['d-foreign'])).get('d-foreign')).toBe(1);
    });

    it('reports the overdue debt of the partner in its currency only', async () => {
        await sale('cp-1', 'd-old', '1', 40, 500);
        await sale('cp-1', 'd-fresh', '2', 3, 200);
        await balance('cp-1', 700);
        expect(await payments.overdueDebt(ctx, PARTNER, 'RUB')).toBe(50_000);
        expect(await payments.overdueDebt(ctx, PARTNER, 'USD')).toBe(0);
        expect(await payments.overdueDebt(ctx, OTHER, 'RUB')).toBe(0);
    });

    describe('a payment that names its order pays that order first', () => {
        it('reads a payment link that carries the sign of its entry, as the ERP sends it', async () => {
            await linkedEntry('d-old', 40, 500, [{ orderErpId: 'o-old', amount: 500 }]);
            await linkedEntry('d-new', 5, 200, [{ orderErpId: 'o-new', amount: 200 }]);
            await linkedEntry('pay-1', 1, -200, [{ orderErpId: 'o-new', amount: -200 }]);
            await balance('cp-1', 500);
            const shares = await payments.paidShares(ctx, PARTNER, ['d-old', 'd-new']);
            expect(shares.get('d-new')).toBe(1);
            expect(shares.get('d-old')).toBe(0);
        });

        it('closes the sale of the named order although an older sale of another order is open', async () => {
            await linkedEntry('d-old', 40, 500, [{ orderErpId: 'o-old', amount: 500 }]);
            await linkedEntry('d-new', 5, 200, [{ orderErpId: 'o-new', amount: 200 }]);
            await linkedEntry('pay-1', 1, -200, [{ orderErpId: 'o-new', amount: 200 }]);
            await balance('cp-1', 500);
            const shares = await payments.paidShares(ctx, PARTNER, ['d-old', 'd-new']);
            expect(shares.get('d-new')).toBe(1);
            expect(shares.get('d-old')).toBe(0);
        });

        it('pays several orders of one payment and the sales of one order oldest first', async () => {
            await linkedEntry('d-a1', 30, 100, [{ orderErpId: 'o-a', amount: 100 }]);
            await linkedEntry('d-a2', 20, 100, [{ orderErpId: 'o-a', amount: 100 }]);
            await linkedEntry('d-b', 10, 300, [{ orderErpId: 'o-b', amount: 300 }]);
            await linkedEntry('pay-1', 1, -450, [
                { orderErpId: 'o-a', amount: 150 },
                { orderErpId: 'o-b', amount: 300 },
            ]);
            await balance('cp-1', 50);
            const shares = await payments.paidShares(ctx, PARTNER, ['d-a1', 'd-a2', 'd-b']);
            expect(shares.get('d-a1')).toBe(1);
            expect(shares.get('d-a2')).toBe(0.5);
            expect(shares.get('d-b')).toBe(1);
        });

        it('keeps an overpayment of one order in the pool that closes the oldest unlinked debt', async () => {
            await sale('cp-1', 'd-old', '1', 40, 500);
            await linkedEntry('d-new', 5, 200, [{ orderErpId: 'o-new', amount: 200 }]);
            await linkedEntry('pay-1', 1, -300, [{ orderErpId: 'o-new', amount: 300 }]);
            await balance('cp-1', 400);
            const shares = await payments.paidShares(ctx, PARTNER, ['d-old', 'd-new']);
            expect(shares.get('d-new')).toBe(1);
            expect(shares.get('d-old')).toBeCloseTo(0.2, 6);
        });

        it('ages the unlinked remainder as before and ignores a payment link to an order without a sale', async () => {
            await sale('cp-1', 'd-old', '1', 40, 500);
            await sale('cp-1', 'd-mid', '2', 30, 300);
            await linkedEntry('pay-1', 1, -650, [{ orderErpId: 'o-none', amount: 650 }]);
            await balance('cp-1', 150);
            const shares = await payments.paidShares(ctx, PARTNER, ['d-old', 'd-mid']);
            expect(shares.get('d-old')).toBe(1);
            expect(shares.get('d-mid')).toBe(0.5);
        });

        it('takes a refund of the linked payment (a positive payment-type entry with the same order) off the paid amount', async () => {
            await linkedEntry('d-new', 5, 200, [{ orderErpId: 'o-new', amount: 200 }]);
            await linkedEntry('pay-1', 2, -200, [{ orderErpId: 'o-new', amount: 200 }]);
            await linkedEntry('refund-1', 1, 50, [{ orderErpId: 'o-new', amount: 50 }], 'Payment');
            await balance('cp-1', 50);
            const shares = await payments.paidShares(ctx, PARTNER, ['d-new']);
            expect(shares.get('d-new')).toBeCloseTo(0.75, 6);
        });
    });
});
