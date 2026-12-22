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
import { DocumentScopePort } from '../../document-scope.port';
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
         VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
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
            "periodTo" timestamp, scope varchar, "registryEntryId" int, "publishedToClient" boolean DEFAULT false, mechanics jsonb NOT NULL DEFAULT '[]');
        CREATE VIEW marketing_activity_mechanic AS SELECT id AS "activityId", "registryEntryId", 0 AS position FROM marketing_activity;
        CREATE TABLE discount_grant_request (id serial PRIMARY KEY, uuid uuid DEFAULT gen_random_uuid());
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
            ].sort(),
        );
        expect((await terms.list(NEIGHBOUR, {}, TYPE)).items.map(i => i.title).sort()).toEqual([
            'Everyone',
            'Neighbour only',
        ]);
    });

    it('gives the steps of a published ladder with the term', async () => {
        const ladder = { metric: 'weight', steps: [{ threshold: 100, percent: 3 }] };
        await marketing('Ladder');
        await dataSource.query(`UPDATE marketing_activity SET mechanics = $1 WHERE title = $2`, [
            JSON.stringify([{ type: 'volume-threshold', ...ladder }]),
            'Ladder',
        ]);
        const row = (await terms.list(ME, {}, TYPE)).items.find(i => i.title === 'Ladder');
        expect(row?.ladder).toMatchObject(ladder);
        await dataSource.query(`DELETE FROM marketing_activity WHERE title = $1`, ['Ladder']);
        await dataSource.query(`DELETE FROM discount_registry_entry WHERE title = $1`, ['Ladder']);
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

describe('myCommercialTerms under an applicability scope', () => {
    it('leaves out terms whose scope does not take the caller, in the list and the total', async () => {
        const [request] = await dataSource.query(
            `INSERT INTO discount_grant_request DEFAULT VALUES RETURNING id, uuid::text AS uuid`,
        );
        await dataSource.query(
            `UPDATE discount_registry_entry SET "grantRequestId" = $1
              WHERE id = (SELECT "registryEntryId" FROM marketing_activity WHERE title = 'Own')`,
            [String(request.id)],
        );
        const asked: Array<string | null> = [];
        const port = new DocumentScopePort();
        port.register({
            outside: async (_c, uuids, counterparty) => {
                asked.push(counterparty);
                return new Set(uuids.filter(u => u === request.uuid));
            },
            attach: async () => undefined,
            exists: async () => false,
            inherit: async () => undefined,
        });
        const scoped = new ClientTermsReadService(createTestConnection(dataSource), port);
        const all = await terms.list(ME, {}, TYPE);
        const mine = await scoped.list(ME, {}, TYPE);
        expect(mine.items.map(i => i.title).sort()).toEqual(
            all.items
                .map(i => i.title)
                .filter(t => t !== 'Own')
                .sort(),
        );
        expect(mine.totalItems).toBe(all.totalItems - 1);
        expect(asked).toEqual(['10']);
    });
});
