import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';
import type { TransactionalConnection } from '@vendure/core';
import {
    createTestConnection,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testRequestContext as ctx,
    testSchemaOptions,
} from 'shared';

import { FlatDiscountReportService } from '../../flat-discount-report.service';
import {
    AMOUNT_KIND,
    OPERATION_KIND,
    QUANTITY_KIND,
    TestPriceType,
    TestSetup,
    UNCONDITIONAL_KIND,
    resetSetupTables,
} from './discount-setup-harness';
import {
    FLAT_REPORT_ENTITIES,
    TestCustomer,
    TestLink,
    TestOrder,
    TestPartner,
    at,
    dateOnly,
    seedCounterparty,
    seedSetup,
    type Seed,
} from './flat-discount-report-harness';

const { schema, extra } = testSchemaOptions('price_entry_flat_report');
let dataSource: DataSource;
let service: FlatDiscountReportService;
let visibleErpIds: string[] | null = null;
let allowedCodes: string[] = ['wholesale'];
const cp: Record<string, number> = {};
const partner: Record<string, number> = {};

const setup = (seed: Seed): Promise<void> => seedSetup(dataSource, seed);

const addCounterparty = (erpId: string, key: string | null): Promise<void> =>
    seedCounterparty(dataSource, cp, partner, erpId, key, dateOnly(-100));

type Options = Parameters<FlatDiscountReportService['findVisible']>[1];
const report = (
    options: Options = {},
    partners = true,
): ReturnType<FlatDiscountReportService['findVisible']> =>
    service.findVisible(ctx, { take: 100, ...options }, partners);

beforeAll(async () => {
    await createTestSchema(schema);
    dataSource = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        entities: FLAT_REPORT_ENTITIES,
        synchronize: true,
    });
    await dataSource.initialize();
    const base = createTestConnection(dataSource);
    const connection = {
        withTransaction: base.withTransaction.bind(base),
        getRepository: (c: never, entity: unknown) =>
            base.getRepository(
                c,
                ((entity as { name?: string }).name === 'DiscountSetup'
                    ? TestSetup
                    : entity) as never,
            ),
    } as unknown as TransactionalConnection;
    service = new FlatDiscountReportService(
        connection,
        {
            visibleErpIdsSql: async () =>
                visibleErpIds
                    ? {
                          sql: 'SELECT c2."erpId" FROM counterparty c2 WHERE c2."erpId" IN (:...frVisible)',
                          params: { frVisible: visibleErpIds.length ? visibleErpIds : [''] },
                      }
                    : null,
        } as never,
        { allowedCodes: async () => allowedCodes } as never,
    );
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

beforeEach(async () => {
    visibleErpIds = null;
    allowedCodes = ['wholesale'];
    await resetSetupTables(dataSource);
    await dataSource.query(
        'TRUNCATE counterparty, partner, partner_counterparty, "order", customer, price_type RESTART IDENTITY',
    );
    await dataSource.getRepository(TestPriceType).save([
        { code: 'wholesale', externalId: 'pt-wholesale' },
        { code: 'hidden', externalId: 'pt-hidden' },
    ]);
    const partners = await dataSource.getRepository(TestPartner).save([
        { number: '1001', name: 'Alpha Group' },
        { number: '1002', name: 'Beta Group' },
    ]);
    partner.alpha = partners[0].id;
    partner.beta = partners[1].id;
    await addCounterparty('cp-a1', 'alpha');
    await addCounterparty('cp-a2', 'alpha');
    await addCounterparty('cp-b1', 'beta');
    await addCounterparty('cp-solo', null);
});

describe('which discounts are flat', () => {
    it('lists unconditional, always-met and zero-threshold rules; skips conditional, ended, inactive, upcoming, markup and unknown ones', async () => {
        await setup({ number: '1', recipients: ['cp-a1'] });
        await setup({
            number: '2',
            recipients: ['cp-a1'],
            conditionName: UNCONDITIONAL_KIND,
        });
        await setup({
            number: '3',
            recipients: ['cp-a1'],
            conditionName: QUANTITY_KIND,
            conditionNumber: 0,
        });
        await setup({
            number: '4',
            recipients: ['cp-a1'],
            conditionName: QUANTITY_KIND,
            conditionNumber: 10,
        });
        await setup({
            number: '5',
            recipients: ['cp-a1'],
            conditionName: AMOUNT_KIND,
            conditionNumber: 500,
        });
        await setup({ number: '6', recipients: ['cp-a1'], validTo: at(30) });
        await setup({ number: '7', recipients: ['cp-a1'], active: false });
        await setup({ number: '8', recipients: ['cp-a1'], validFrom: at(5) });
        await setup({ number: '9', recipients: ['cp-a1'], percent: -3 });
        await setup({ number: '10', recipients: ['cp-a1'], percent: 0 });
        await setup({ number: '11', recipients: ['cp-a1'], conditionName: 'unknown-kind' });
        await setup({ number: '12', recipients: ['cp-a1'], conditionName: OPERATION_KIND });
        const rows = await report();
        const numbers = rows.items.flatMap(r => r.lines.map(l => l.documentNumber)).sort();
        expect(numbers).toEqual(['1', '2', '3']);
    });

    it('skips a setup for everyone: it names no counterparty to review', async () => {
        await setup({ number: '1', recipients: [''] });
        await setup({ number: '2', recipients: [] });
        expect((await report()).totalItems).toBe(0);
    });

    it('skips a setup bound to a price type the caller may not read', async () => {
        await setup({ number: '1', recipients: ['cp-a1'], priceTypeErpId: 'pt-hidden' });
        await setup({ number: '2', recipients: ['cp-a1'], priceTypeErpId: 'pt-wholesale' });
        const lines = (await report()).items.flatMap(r => r.lines);
        expect(lines.map(l => l.documentNumber)).toEqual(['2']);
    });
});

describe('grouping by partner', () => {
    it('gives one row per partner with its counterparties underneath, percent-first', async () => {
        await setup({ number: '1', recipients: ['cp-a1'], percent: 4 });
        await setup({ number: '2', recipients: ['cp-a2'], percent: 9 });
        await setup({ number: '3', recipients: ['cp-b1', 'cp-solo'], percent: 6 });
        const { items, totalItems } = await report();
        expect(totalItems).toBe(3);
        expect(items.map(i => i.partnerName)).toEqual(['Alpha Group', 'Beta Group', null]);
        const alpha = items[0];
        expect(alpha).toMatchObject({ counterpartyCount: 2, discountCount: 2, maxPercent: 9 });
        expect(alpha.lines.map(l => [l.counterpartyName, l.percent])).toEqual([
            ['cp-a2', 9],
            ['cp-a1', 4],
        ]);
        expect(items[2].partnerId).toBeNull();
        expect(items[2].lines.map(l => l.counterpartyName)).toEqual(['cp-solo']);
    });

    it('counts a counterparty with two flat discounts once and lists both', async () => {
        await setup({ number: '1', recipients: ['cp-a1'], percent: 4 });
        await setup({ number: '2', recipients: ['cp-a1'], percent: 5 });
        const [alpha] = (await report()).items;
        expect(alpha.counterpartyCount).toBe(1);
        expect(alpha.discountCount).toBe(2);
        expect(alpha.lines).toHaveLength(2);
    });

    it('follows the current partner link, not an ended one', async () => {
        await dataSource
            .getRepository(TestLink)
            .update({ counterpartyId: cp['cp-a1'] }, { validTo: dateOnly(-10) });
        await setup({ number: '1', recipients: ['cp-a1'] });
        const [row] = (await report()).items;
        expect(row.partnerId).toBeNull();
    });

    it('pages the partners and reports the total', async () => {
        await setup({ number: '1', recipients: ['cp-a1'], percent: 9 });
        await setup({ number: '2', recipients: ['cp-b1'], percent: 6 });
        await setup({ number: '3', recipients: ['cp-solo'], percent: 3 });
        const second = await report({ take: 1, skip: 1 });
        expect(second.totalItems).toBe(3);
        expect(second.items.map(i => i.partnerName)).toEqual(['Beta Group']);
    });
});

describe('scope', () => {
    it('shows only visible counterparties and drops a partner with none of them', async () => {
        await setup({ number: '1', recipients: ['cp-a1', 'cp-a2'], percent: 7 });
        await setup({ number: '2', recipients: ['cp-b1'], percent: 8 });
        visibleErpIds = ['cp-a1'];
        const { items, totalItems } = await report();
        expect(totalItems).toBe(1);
        expect(items[0].counterpartyCount).toBe(1);
        expect(JSON.stringify(items)).not.toContain('cp-a2');
        expect(JSON.stringify(items)).not.toContain('Beta');
    });

    it('shows nothing for a caller who sees no counterparty', async () => {
        await setup({ number: '1', recipients: ['cp-a1'] });
        visibleErpIds = [];
        expect(await report()).toEqual({ items: [], totalItems: 0 });
    });

    it('without the partners right groups everything nameless; partner filter is refused', async () => {
        await setup({ number: '1', recipients: ['cp-a1', 'cp-b1'], percent: 7 });
        const all = await report({}, false);
        expect(all.items).toHaveLength(1);
        expect(all.items[0]).toMatchObject({
            partnerId: null,
            partnerName: null,
            counterpartyCount: 2,
        });
        expect(JSON.stringify(all)).not.toMatch(/Alpha|Beta|1001/);
        expect((await report({ search: 'Alpha' }, false)).totalItems).toBe(0);
        const byPartner = report({ filter: { partner: { in: [String(partner.alpha)] } } }, false);
        await expect(byPartner).rejects.toThrow();
    });
});

describe('last order date', () => {
    it('takes the latest placed order, by counterparty field or customer', async () => {
        await setup({ number: '1', recipients: ['cp-a1', 'cp-a2', 'cp-solo'] });
        const customer = await dataSource
            .getRepository(TestCustomer)
            .save({ customFieldsCounterpartyid: String(cp['cp-a2']) });
        await dataSource.getRepository(TestOrder).save([
            { orderPlacedAt: at(-40), customFieldsCounterpartyid: String(cp['cp-a1']) },
            { orderPlacedAt: at(-3), customFieldsCounterpartyid: String(cp['cp-a1']) },
            { orderPlacedAt: null, customFieldsCounterpartyid: String(cp['cp-a1']) },
            { orderPlacedAt: at(-9), customerId: customer.id },
        ]);
        const [alpha, solo] = (await report()).items;
        expect(solo.lines[0].lastOrderAt).toBeNull();
        const byName = Object.fromEntries(
            alpha.lines.map(l => [l.counterpartyName, l.lastOrderAt]),
        );
        expect(byName['cp-a1']?.getTime()).toBeCloseTo(at(-3).getTime(), -4);
        expect(byName['cp-a2']?.getTime()).toBeCloseTo(at(-9).getTime(), -4);
        expect(alpha.lastOrderAt?.getTime()).toBeCloseTo(at(-3).getTime(), -4);
    });
});

describe('filter and search', () => {
    beforeEach(async () => {
        await setup({ number: '71', recipients: ['cp-a1'], percent: 4 });
        await setup({ number: '72', recipients: ['cp-b1'], percent: 6 });
    });

    it('filters by partner id and by customer name', async () => {
        const byPartner = await report({ filter: { partner: { in: [String(partner.beta)] } } });
        expect(byPartner.items.map(i => i.partnerName)).toEqual(['Beta Group']);
        const byCustomer = await report({ filter: { customer: { in: ['cp-a1'] } } });
        expect(byCustomer.items.map(i => i.partnerName)).toEqual(['Alpha Group']);
    });

    it('searches the partner name, a counterparty name and a document number', async () => {
        expect((await report({ search: 'beta' })).items.map(i => i.partnerName)).toEqual([
            'Beta Group',
        ]);
        expect((await report({ search: 'cp-a1' })).totalItems).toBe(1);
        expect((await report({ search: '72' })).items[0].lines[0].documentNumber).toBe('72');
    });
});
