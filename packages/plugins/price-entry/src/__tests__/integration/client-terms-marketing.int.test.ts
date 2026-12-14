import { afterAll, beforeAll, describe, expect, it } from 'vitest';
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
import { TestRegistryEntry } from './discount-registry-harness';

const { schema, extra } = testSchemaOptions('price_entry_client_marketing');
const day = (n: number): Date => new Date(Date.now() + n * 24 * 60 * 60 * 1000);
const as = (userId: number): RequestContext =>
    ({ activeUserId: userId, languageCode: 'en' }) as unknown as RequestContext;
const TYPE = 'price-type-wholesale';
const ME = as(1);
const NEIGHBOUR = as(2);

let dataSource: DataSource;
let terms: ClientTermsReadService;
let seq = 0;

async function marketing(
    title: string,
    over: {
        status?: string;
        counterpartyIds?: string[] | null;
        scope?: string;
        published?: boolean;
    } = {},
): Promise<void> {
    const n = ++seq;
    const entry = await dataSource.getRepository(TestRegistryEntry).save({
        number: String(2000000000 + n),
        priceTypeCode: 'price-type-wholesale',
        status: over.status ?? 'materialized',
        publishedToClient: false,
        percent: 9,
        validFrom: day(-5),
        validTo: day(30),
        facetCode: 'brand',
        facetValueCode: 'acme',
        counterpartyIds: over.counterpartyIds === undefined ? ['10'] : over.counterpartyIds,
    });
    await dataSource.query(
        `INSERT INTO marketing_activity (number, title, "periodFrom", "periodTo", scope, "registryEntryId", "publishedToClient")
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
            String(3000000000 + n),
            title,
            day(-2),
            day(20),
            over.scope ?? 'customers',
            entry.id,
            over.published ?? true,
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
        CREATE TABLE marketing_activity (id serial PRIMARY KEY, uuid uuid DEFAULT gen_random_uuid(), number varchar, title varchar, "periodFrom" timestamp,
            "periodTo" timestamp, scope varchar, "registryEntryId" int, "publishedToClient" boolean DEFAULT false);
        CREATE TABLE facet (id int PRIMARY KEY, code varchar);
        CREATE TABLE facet_value (id int PRIMARY KEY, code varchar, "facetId" int);
        CREATE TABLE facet_value_translation (id serial PRIMARY KEY, "baseId" int, "languageCode" varchar, name varchar);
        INSERT INTO customer VALUES (1, 1, NULL, '10'), (2, 2, NULL, '11');
        INSERT INTO facet VALUES (1, 'brand');
        INSERT INTO facet_value VALUES (1, 'acme', 1);
        INSERT INTO facet_value_translation ("baseId", "languageCode", name) VALUES (1, 'en', 'Acme');
    `);
    terms = new ClientTermsReadService(createTestConnection(dataSource));
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

describe('myCommercialTerms, marketing activities', () => {
    it('shows only published settled activities of the own counterparty or of all customers', async () => {
        await marketing('Own');
        await marketing('Everyone', { scope: 'all', counterpartyIds: null });
        await marketing('Neighbour only', { counterpartyIds: ['11'] });
        await marketing('Not shown', { published: false });
        await marketing('Pending', { status: 'pending' });
        await marketing('Rejected', { status: 'rejected' });
        const mine = await terms.list(ME, {}, TYPE);
        expect(mine.items.map(i => i.title).sort()).toEqual(['Everyone', 'Own']);
        expect(mine.totalItems).toBe(2);
        expect(mine.items[0]).toMatchObject({
            kind: 'marketing',
            percent: 9,
            status: 'active',
            productGroupName: 'Acme',
        });
        expect(Object.keys(mine.items[0]).sort()).toEqual(
            [
                'benefitType',
                'currencyCode',
                'fixedPrice',
                'kind',
                'number',
                'percent',
                'productGroupName',
                'status',
                'stoppedAt',
                'title',
                'uuid',
                'validFrom',
                'validTo',
            ].sort(),
        );
        expect((await terms.list(NEIGHBOUR, {}, TYPE)).items.map(i => i.title).sort()).toEqual([
            'Everyone',
            'Neighbour only',
        ]);
    });

    it('hides an all-customers activity of another price type, keeps a named one', async () => {
        const other = await terms.list(ME, {}, 'price-type-retail');
        expect(other.items.map(i => i.title)).toEqual(['Own']);
        expect((await terms.list(ME, {}, null)).items.map(i => i.title)).toEqual(['Own']);
    });

    it('filters by kind and does not list a marketing registry row as special terms', async () => {
        await dataSource.getRepository(TestRegistryEntry).save({
            number: '2999999999',
            priceTypeCode: 'price-type-wholesale',
            status: 'materialized',
            publishedToClient: true,
            percent: 3,
            validFrom: day(-1),
            validTo: day(9),
            counterpartyIds: ['10'],
            title: 'Plain terms',
        });
        await marketing('Published promo', { published: true });
        const all = await terms.list(ME, {}, TYPE);
        expect(all.items.filter(i => i.title === 'Plain terms')).toHaveLength(1);
        expect(
            (await terms.list(ME, { kind: 'special-terms' }, TYPE)).items.every(
                i => i.kind === 'special-terms',
            ),
        ).toBe(true);
        const only = await terms.list(ME, { kind: 'marketing' }, TYPE);
        expect(only.items.every(i => i.kind === 'marketing')).toBe(true);
        expect(only.totalItems).toBe(only.items.length);
        expect(all.totalItems).toBe(
            only.totalItems + (await terms.list(ME, { kind: 'special-terms' }, TYPE)).totalItems,
        );
    });

    it('shows a stopped term as stopped, with the moment it ended', async () => {
        await dataSource.getRepository(TestRegistryEntry).save({
            number: '2888888888',
            priceTypeCode: 'price-type-wholesale',
            status: 'materialized',
            publishedToClient: true,
            percent: 3,
            validFrom: day(-1),
            validTo: day(9),
            stoppedAt: day(0),
            stopReason: 'internal',
            counterpartyIds: ['10'],
            title: 'Stopped terms',
        });
        const row = (await terms.list(ME, {}, TYPE)).items.find(i => i.title === 'Stopped terms');
        expect(row?.status).toBe('stopped');
        expect(row?.stoppedAt).toBeInstanceOf(Date);
        expect(JSON.stringify(row)).not.toContain('internal');
    });
});
