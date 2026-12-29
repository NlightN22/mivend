import { afterAll, beforeAll, describe, expect, it, vi, type Mock } from 'vitest';
import { DataSource } from 'typeorm';
import type { RequestContext } from '@vendure/core';
import {
    createTestConnection,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import { ClientTermsReadService } from '../../client-terms-read.service';
import { DiscountRegistryService } from '../../discount-registry.service';
import { PriceExplanationService } from '../../price-explanation.service';
import { TestRegistryEntry, mapEntity, sequentialNumbering } from './discount-registry-harness';

const { schema, extra } = testSchemaOptions('price_entry_client_terms');
const day = (n: number): Date => new Date(Date.now() + n * 24 * 60 * 60 * 1000);
const as = (userId: number | null): RequestContext =>
    ({ activeUserId: userId, languageCode: 'en' }) as unknown as RequestContext;
const ME = as(1);
const NEIGHBOUR = as(2);
const STRANGER = as(3);
const NOBODY = as(4);

let dataSource: DataSource;
let terms: ClientTermsReadService;
let explain: PriceExplanationService;
let winnerFor: Mock;
let registry: DiscountRegistryService;
let seq = 0;

const term = (over: Partial<TestRegistryEntry>): Promise<TestRegistryEntry> =>
    dataSource.getRepository(TestRegistryEntry).save({
        number: String(2000000000 + ++seq),
        priceTypeCode: 'price-type-wholesale',
        status: 'materialized',
        publishedToClient: true,
        percent: 7,
        validFrom: day(-5),
        validTo: day(30),
        counterpartyIds: ['10'],
        ...over,
    });

async function line(
    orderId: number,
    customerId: number,
    counterparty: string | null,
    lineId: number,
): Promise<void> {
    await dataSource.query(
        `INSERT INTO "order" (id, "customerId", "customFieldsCounterpartyid") VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
        [orderId, customerId, counterparty],
    );
    await dataSource.query(`INSERT INTO order_line (id, "orderId") VALUES ($1, $2)`, [
        lineId,
        orderId,
    ]);
}

async function trace(
    orderId: number,
    lineId: number,
    over: Record<string, unknown> = {},
    confirmationNo = 1,
): Promise<void> {
    const row = {
        kind: 'grant',
        ruleId: 'rule-a',
        percent: 7,
        basePrice: 1000,
        storedUnitPrice: 930,
        ...over,
    };
    await dataSource.query(
        `INSERT INTO price_decision_trace ("orderId", "orderLineId", "confirmationNo", kind, "ruleId", percent, "basePrice", "storedUnitPrice")
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [
            orderId,
            lineId,
            confirmationNo,
            row.kind,
            row.ruleId,
            row.percent,
            row.basePrice,
            row.storedUnitPrice,
        ],
    );
}

beforeAll(async () => {
    await createTestSchema(schema);
    dataSource = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        entities: [TestRegistryEntry],
        synchronize: true,
    });
    await dataSource.initialize();
    await dataSource.query(`
        CREATE TABLE customer (id int PRIMARY KEY, "userId" int, "deletedAt" timestamp, "customFieldsCounterpartyid" varchar);
        CREATE TABLE "order" (id int PRIMARY KEY, "customerId" int, "customFieldsCounterpartyid" varchar);
        CREATE TABLE order_line (id int PRIMARY KEY, "orderId" int);
        CREATE TABLE price_decision_trace (id serial PRIMARY KEY, "orderId" int, "orderLineId" int, "confirmationNo" int, kind varchar,
            "ruleId" varchar, percent double precision, "basePrice" int, "storedUnitPrice" int, candidates jsonb DEFAULT '[]');
        CREATE TABLE marketing_activity (id serial PRIMARY KEY, uuid uuid DEFAULT gen_random_uuid(), number varchar, title varchar, "periodFrom" timestamp,
            "periodTo" timestamp, scope varchar, "registryEntryId" int, "publishedToClient" boolean DEFAULT false, mechanics jsonb NOT NULL DEFAULT '[]');
        CREATE VIEW marketing_activity_mechanic AS SELECT id AS "activityId", "registryEntryId", 0 AS position FROM marketing_activity;
        CREATE TABLE facet (id int PRIMARY KEY, code varchar);
        CREATE TABLE facet_value (id int PRIMARY KEY, code varchar, "facetId" int);
        CREATE TABLE facet_value_translation (id serial PRIMARY KEY, "baseId" int, "languageCode" varchar, name varchar);
        INSERT INTO customer VALUES (1, 1, NULL, '10'), (2, 2, NULL, '11'), (3, 3, NULL, '12'), (4, 4, NULL, NULL);
        INSERT INTO facet VALUES (1, 'brand');
        INSERT INTO facet_value VALUES (1, 'acme', 1);
        INSERT INTO facet_value_translation ("baseId", "languageCode", name) VALUES (1, 'ru', 'Акме'), (1, 'en', 'Acme');
    `);
    const connection = createTestConnection(dataSource);
    terms = new ClientTermsReadService(connection);
    winnerFor = vi.fn(async () => ({
        kind: 'grant',
        ruleId: 'rule-v',
        percent: 7,
        basePrice: 1000,
        storedUnitPrice: 930,
    }));
    explain = new PriceExplanationService(connection, terms, { winnerFor } as never);
    registry = new DiscountRegistryService(mapEntity(connection), sequentialNumbering());
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

describe('myCommercialTerms', () => {
    it('gives the steps of special terms given as a ladder, and none for a flat percent', async () => {
        const ladder = {
            metric: 'weight',
            steps: [
                { threshold: 100, percent: 3 },
                { threshold: 500, percent: 7 },
            ],
        };
        await term({ title: 'Stepped', counterpartyIds: ['10'], ladder });
        await term({ title: 'Flat', counterpartyIds: ['10'] });
        const { items } = await terms.list(ME);
        expect(items.find(i => i.title === 'Stepped')).toMatchObject({ percent: 7, ladder });
        expect(items.find(i => i.title === 'Flat')?.ladder).toBeNull();
        expect((await terms.list(NEIGHBOUR)).items).toEqual([]);
        await dataSource.query(
            `DELETE FROM discount_registry_entry WHERE title IN ('Stepped', 'Flat')`,
        );
    });

    it('shows only published settled terms naming the caller own counterparty, with exactly the client fields', async () => {
        const own = await term({
            title: 'Spring',
            facetCode: 'brand',
            facetValueCode: 'acme',
            counterpartyIds: ['10', '11'],
        });
        await term({ counterpartyIds: ['11'] });
        await term({ counterpartyIds: ['12', '13'] });
        await term({ counterpartyIds: null });
        await term({ counterpartyIds: [] });
        await term({ publishedToClient: false });
        await term({ status: 'pending' });
        await term({ status: 'rejected' });
        const { items, totalItems } = await terms.list(ME);
        expect(totalItems).toBe(1);
        expect(items).toHaveLength(1);
        expect(Object.keys(items[0]).sort()).toEqual([
            'benefitType',
            'currencyCode',
            'fixedPrice',
            'kind',
            'ladder',
            'number',
            'percent',
            'productGroupName',
            'status',
            'stoppedAt',
            'title',
            'uuid',
            'validFrom',
            'validTo',
        ]);
        expect(items[0]).toMatchObject({
            kind: 'special-terms',
            number: own.number,
            title: 'Spring',
            percent: 7,
            status: 'active',
            productGroupName: 'Acme',
        });
    });

    it('never shows a markup, even a row marked as published', async () => {
        const markup = await term({ benefitType: 'markup', percent: -10, counterpartyIds: ['10'] });
        expect((await terms.list(ME)).items.map(i => i.number)).not.toContain(markup.number);
    });

    it('does not show a term of the caller to a neighbour counterparty of the same partner or a stranger', async () => {
        await term({ title: 'Only me', counterpartyIds: ['10'] });
        expect((await terms.list(ME)).items.map(i => i.title)).toContain('Only me');
        expect((await terms.list(NEIGHBOUR)).items.map(i => i.title)).not.toContain('Only me');
        expect((await terms.list(STRANGER)).totalItems).toBe(1);
        expect((await terms.list(STRANGER)).items[0].number).not.toBe(
            (await terms.list(ME)).items[0].number,
        );
    });

    it('answers empty for a customer without a counterparty and for no login', async () => {
        expect(await terms.list(NOBODY)).toEqual({ items: [], totalItems: 0 });
        expect(await terms.list(as(null))).toEqual({ items: [], totalItems: 0 });
    });

    it('classifies active, upcoming and ended', async () => {
        await term({
            counterpartyIds: ['20'],
            title: 'ended',
            validFrom: day(-30),
            validTo: day(-2),
        });
        await term({
            counterpartyIds: ['20'],
            title: 'upcoming',
            validFrom: day(3),
            validTo: day(40),
        });
        await term({ counterpartyIds: ['20'], title: 'active' });
        await dataSource.query(`INSERT INTO customer VALUES (20, 20, NULL, '20')`);
        const { items } = await terms.list(as(20));
        expect(items.map(i => [i.title, i.status])).toEqual([
            ['active', 'active'],
            ['upcoming', 'upcoming'],
            ['ended', 'ended'],
        ]);
    });

    it('bounds take at 50 and pages by skip', async () => {
        await dataSource.query(`INSERT INTO customer VALUES (30, 30, NULL, '30')`);
        for (let i = 0; i < 60; i++) await term({ counterpartyIds: ['30'] });
        const first = await terms.list(as(30), { take: 1000 });
        expect(first.items).toHaveLength(50);
        expect(first.totalItems).toBe(60);
        expect((await terms.list(as(30), { take: 1000, skip: 50 })).items).toHaveLength(10);
        expect((await terms.list(as(30), { take: 0 })).items).toEqual([]);
        expect((await terms.list(as(30), { take: -5 })).items).toEqual([]);
    });
});

describe('priceExplanation', () => {
    it('names a published special term of the caller and only the winner', async () => {
        await term({ ruleErpId: 'rule-a', title: 'Spring', counterpartyIds: ['10'] });
        await line(100, 1, null, 1000);
        await trace(100, 1000, { kind: 'grant', ruleId: 'rule-a' });
        const result = await explain.forOrderLine(ME, 1000);
        expect(Object.keys(result ?? {}).sort()).toEqual([
            'benefitType',
            'percent',
            'price',
            'referencePrice',
            'sourceKind',
            'sourceNumber',
            'sourceTitle',
        ]);
        expect(result).toMatchObject({
            sourceKind: 'personal',
            sourceTitle: 'Spring',
            percent: 7,
            referencePrice: 1000,
            price: 930,
        });
        expect(result?.sourceNumber).toMatch(/^2000000\d+$/);
    });

    it('gives only the kind when the special term is not published, pending, or names another counterparty', async () => {
        await term({ ruleErpId: 'rule-hidden', publishedToClient: false });
        await term({ ruleErpId: 'rule-pending', status: 'pending' });
        await term({ ruleErpId: 'rule-foreign', counterpartyIds: ['11'] });
        let lineId = 1100;
        for (const ruleId of ['rule-hidden', 'rule-pending', 'rule-foreign', 'rule-unknown']) {
            await line(110 + lineId, 1, '10', ++lineId);
            await trace(110 + lineId - 1, lineId, { ruleId });
            expect(await explain.forOrderLine(ME, lineId)).toMatchObject({
                sourceKind: 'personal',
                sourceNumber: null,
                sourceTitle: null,
            });
        }
    });

    it('maps the other winners and takes the newest confirmation set', async () => {
        const cases: Array<[string, string]> = [
            ['ladder', 'volume'],
            ['promo', 'promo'],
            ['none', 'list'],
            ['manual', 'personal'],
            ['setup', 'personal'],
        ];
        let lineId = 1200;
        for (const [kind, expected] of cases) {
            await line(1200 + lineId, 1, '10', ++lineId);
            await trace(1200 + lineId - 1, lineId, { kind, ruleId: null });
            expect((await explain.forOrderLine(ME, lineId))?.sourceKind).toBe(expected);
        }
        await trace(
            1200 + lineId - 1,
            lineId,
            { kind: 'ladder', ruleId: null, storedUnitPrice: 900 },
            2,
        );
        expect(await explain.forOrderLine(ME, lineId)).toMatchObject({
            sourceKind: 'volume',
            price: 900,
        });
    });

    it('answers null for a foreign line, a line without a trace, an unknown id and a customer without a counterparty', async () => {
        await line(300, 3, '12', 3000);
        await trace(300, 3000);
        await line(310, 1, '10', 3100);
        expect(await explain.forOrderLine(ME, 3000)).toBeNull();
        expect(await explain.forOrderLine(NEIGHBOUR, 1000)).toBeNull();
        expect(await explain.forOrderLine(ME, 3100)).toBeNull();
        expect(await explain.forOrderLine(ME, 987654)).toBeNull();
        expect(await explain.forOrderLine(ME, '1; DROP TABLE x')).toBeNull();
        expect(await explain.forOrderLine(ME, '2147483648')).toBeNull();
        expect(await explain.forOrderLine(ME, '9999999999')).toBeNull();
        expect(await explain.forOrderLine(NOBODY, 3000)).toBeNull();
        expect(await explain.forOrderLine(as(null), 1000)).toBeNull();
    });
});

describe('priceExplanationForVariant', () => {
    it('names the published special term of the caller and nothing of the loser', async () => {
        await term({ ruleErpId: 'rule-v', title: 'Autumn', counterpartyIds: ['10'] });
        const result = await explain.forVariant(ME, 55);
        expect(result).toMatchObject({ sourceKind: 'personal', sourceTitle: 'Autumn', price: 930 });
        expect(Object.keys(result ?? {}).sort()).toEqual([
            'benefitType',
            'percent',
            'price',
            'referencePrice',
            'sourceKind',
            'sourceNumber',
            'sourceTitle',
        ]);
    });

    it('does not name a term of another counterparty, an unpublished or a pending one', async () => {
        await dataSource.query(`DELETE FROM discount_registry_entry`);
        await term({ ruleErpId: 'rule-v', title: 'Foreign', counterpartyIds: ['11'] });
        await term({ ruleErpId: 'rule-v', title: 'Hidden', publishedToClient: false });
        await term({ ruleErpId: 'rule-v', title: 'Pending', status: 'pending' });
        expect(await explain.forVariant(ME, 55)).toMatchObject({
            sourceKind: 'personal',
            sourceNumber: null,
            sourceTitle: null,
        });
        await term({ ruleErpId: 'rule-v', title: 'Mine', counterpartyIds: ['11'] });
        expect((await explain.forVariant(NEIGHBOUR, 55))?.sourceTitle).toBe('Mine');
        expect((await explain.forVariant(ME, 55))?.sourceTitle).toBeNull();
    });

    it('answers null for a customer without a counterparty and when there is no price', async () => {
        expect(await explain.forVariant(NOBODY, 55)).toBeNull();
        expect(await explain.forVariant(as(null), 55)).toBeNull();
        winnerFor.mockResolvedValueOnce(null as never);
        expect(await explain.forVariant(ME, 55)).toBeNull();
    });
});

describe('publishSpecialTerms', () => {
    const allowed = ['price-type-wholesale'];

    it('refuses to publish a markup', async () => {
        const markup = await term({
            benefitType: 'markup',
            percent: -10,
            publishedToClient: false,
        });
        await expect(registry.setPublished(ME, markup.id, true, allowed)).rejects.toThrow(/markup/);
    });

    it('publishes only a settled row, idempotently, and always withdraws', async () => {
        const pending = await term({ status: 'pending', publishedToClient: false });
        await expect(registry.setPublished(ME, pending.id, true, allowed)).rejects.toThrow(
            /settled/,
        );
        const settled = await term({ publishedToClient: false });
        expect((await registry.setPublished(ME, settled.id, true, allowed)).publishedToClient).toBe(
            true,
        );
        expect((await registry.setPublished(ME, settled.id, true, allowed)).publishedToClient).toBe(
            true,
        );
        expect(
            (await registry.setPublished(ME, settled.id, false, allowed)).publishedToClient,
        ).toBe(false);
        const stale = await term({ status: 'rejected', publishedToClient: true });
        expect((await registry.setPublished(ME, stale.id, false, allowed)).publishedToClient).toBe(
            false,
        );
    });

    it('does not reach a row of a price type the staff member cannot see', async () => {
        const hidden = await term({
            priceTypeCode: 'price-type-confidential',
            publishedToClient: false,
        });
        await expect(registry.setPublished(ME, hidden.id, true, allowed)).rejects.toThrow();
    });

    it('survives two concurrent publishers', async () => {
        const row = await term({ publishedToClient: false });
        const results = await Promise.all([
            registry.setPublished(ME, row.id, true, allowed),
            registry.setPublished(ME, row.id, true, allowed),
        ]);
        expect(results.map(r => r.publishedToClient)).toEqual([true, true]);
    });
});
