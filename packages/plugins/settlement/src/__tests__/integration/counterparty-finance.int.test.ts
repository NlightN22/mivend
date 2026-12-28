import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { dropTestSchema } from 'shared';

import { CounterpartyFinanceService } from '../../counterparty-finance.service';
import { createHarness, ctx, documentInput } from './settlement-harness';
import type { Harness } from './settlement-harness';

let h: Harness;
let service: CounterpartyFinanceService;

beforeAll(async () => {
    h = await createHarness('counterparty_finance');
    await h.dataSource.query(
        `CREATE TABLE counterparty (id serial primary key, "erpId" varchar, "paymentDelayDays" int)`,
    );
    await h.dataSource.query(
        `CREATE TABLE contract (id serial primary key, "contractType" varchar, name varchar, "controlledIndividually" boolean, "debtDaysLimit" int, "isCustomerContract" boolean)`,
    );
    await h.dataSource.query(
        `CREATE TABLE organization_requisites (id serial primary key, "erpId" varchar, "legalName" varchar)`,
    );
    service = new CounterpartyFinanceService(h.connection);
});
afterAll(async () => {
    await h.dataSource.destroy();
    await dropTestSchema(h.schema);
});
beforeEach(async () => {
    await h.dataSource.query(
        'TRUNCATE settlement_document, settlement_balance, counterparty, contract RESTART IDENTITY CASCADE',
    );
    await h.dataSource.query(
        `INSERT INTO counterparty ("erpId", "paymentDelayDays") VALUES ('cp-1', 10), ('cp-2', 10), ('cp-3', 10)`,
    );
    await h.dataSource.query(
        `INSERT INTO contract (name, "isCustomerContract") VALUES ('Main', true)`,
    );
    for (const n of [1, 2, 3]) h.counterparties.set(`cp-${n}`, n);
    h.contracts.set('ct-1', 1);
});

const balance = (cp: string, currency: string, closing: number): Promise<unknown> =>
    h.balances.apply(ctx, {
        key: `org-1:${cp}:ct-1:${currency}`,
        version: '2026-10-01T10:00:00Z',
        isDeleted: false,
        organizationErpId: 'org-1',
        counterpartyErpId: cp,
        contractErpId: 'ct-1',
        currency,
        openingDate: null,
        openingBalance: 0,
        closingBalance: closing,
    });

describe('CounterpartyFinanceService on real Postgres', () => {
    it('reads two currencies per counterparty in one batch and leaves a counterparty without a balance absent', async () => {
        await balance('cp-1', 'RUB', 10);
        await balance('cp-1', 'USD', 3);
        await balance('cp-2', 'RUB', -5);
        const batch = await service.read(ctx, ['1', '2', '3']);
        const byId = new Map(batch.rows.map(r => [r.counterpartyId, r]));
        expect([...byId.keys()].sort()).toEqual(['1', '2']);
        expect(
            byId
                .get('1')
                ?.figures.map(f => [f.currency, f.balanceMinor])
                .sort(),
        ).toEqual([
            ['RUB', 1000],
            ['USD', 300],
        ]);
        expect(byId.get('2')?.figures[0]).toMatchObject({ currency: 'RUB', balanceMinor: -500 });
    });

    it('never reads a counterparty that was not asked for', async () => {
        await balance('cp-1', 'RUB', 10);
        await balance('cp-3', 'RUB', 99);
        const batch = await service.read(ctx, ['1']);
        expect(batch.rows.map(r => r.counterpartyId)).toEqual(['1']);
        expect(batch.aging.reduce((s, a) => s + a.notDueMinor + a.overdue1to30Minor, 0)).toBe(0);
    });

    it('ages the open amount by currency over the whole set', async () => {
        await balance('cp-1', 'RUB', 10);
        await h.documents.apply(
            ctx,
            documentInput('d1', {
                date: new Date('2020-01-01T00:00:00Z'),
                entries: [
                    {
                        organizationErpId: 'org-1',
                        counterpartyErpId: 'cp-1',
                        contractErpId: 'ct-1',
                        currency: 'RUB',
                        amount: 10,
                        dueDate: new Date('2020-02-01T00:00:00Z'),
                        orderLinks: [],
                    },
                ],
            }),
        );
        const batch = await service.read(ctx, ['1', '2']);
        expect(batch.aging).toEqual([
            {
                currency: 'RUB',
                notDueMinor: 0,
                overdue1to30Minor: 0,
                overdue31to60Minor: 0,
                overdueOver60Minor: 1000,
            },
        ]);
        expect(batch.rows[0].figures[0].overdueMinor).toBe(1000);
    });

    it('the exchange freshness is the newest balance write of anyone, null on an empty ledger', async () => {
        expect(await service.exchangeAsOf(ctx)).toBeNull();
        await balance('cp-1', 'RUB', 10);
        await h.dataSource.query(
            `UPDATE settlement_balance SET "updatedAt" = '2026-12-18T04:08:00Z'`,
        );
        await balance('cp-2', 'RUB', 5);
        await h.dataSource.query(
            `UPDATE settlement_balance SET "updatedAt" = '2026-12-28T06:00:00Z' WHERE "counterpartyId" = '2'`,
        );
        expect((await service.exchangeAsOf(ctx))?.toISOString()).toBe('2026-12-28T06:00:00.000Z');
    });

    it('fails closed over the counterparty ceiling', async () => {
        const ids = Array.from({ length: 501 }, (_, i) => String(i + 1));
        await expect(service.read(ctx, ids)).rejects.toMatchObject({
            extensions: { code: 'QUERY_TOO_LARGE' },
        });
    });
});
