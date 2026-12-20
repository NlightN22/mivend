import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';
import { AutoIncrementIdStrategy, LanguageCode, RequestContext } from '@vendure/core';
import { setEntityIdStrategy } from '@vendure/core/dist/entity/set-entity-id-strategy';
import type { NumberingService } from '@mivend/plugin-numbering';
import {
    createTestConnection,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import { CommercialPolicyQueryService } from '../../commercial-policy-query.service';
import { CommercialPolicyReadService } from '../../commercial-policy-read.service';
import { CommercialPolicyService, type SavePolicyInput } from '../../commercial-policy.service';
import { PolicyScopeAccess } from '../../policy-scope-access';
import { CommercialPolicyVersion } from '../../entities/commercial-policy-version.entity';
import { CommercialPolicy } from '../../entities/commercial-policy.entity';

// Real Postgres: lifecycle, immutability of published versions, concurrent writers and the read port.
const ENTITIES = [CommercialPolicy, CommercialPolicyVersion];
const { schema, extra } = testSchemaOptions('commercial_policies');
const ctx = { languageCode: LanguageCode.en } as unknown as RequestContext;

const TABLES = `
CREATE TABLE counterparty_group_erp (id serial primary key, "erpId" varchar, "parentId" varchar, name varchar);
CREATE TABLE counterparty (id serial primary key, "erpGroupLabel" varchar);
CREATE TABLE partner (id serial primary key, uuid uuid not null, name varchar, "retiredIntoPartnerId" int);
CREATE TABLE partner_counterparty (id serial primary key, "partnerId" int, "counterpartyId" int,
  "validFrom" date default '2020-01-01', "validTo" date);
CREATE TABLE facet (id serial primary key, code varchar);
CREATE TABLE facet_value (id serial primary key, code varchar, "facetId" int);
CREATE TABLE facet_value_translation (id serial primary key, "baseId" int, "languageCode" varchar, name varchar);
`;
const PARTNER = '11111111-1111-4111-8111-111111111111';

let db: DataSource;
let service: CommercialPolicyService;
let queries: CommercialPolicyQueryService;
let reader: CommercialPolicyReadService;
let numbers = 0;

const input = (over: Partial<SavePolicyInput> = {}): SavePolicyInput => ({
    kind: 'limit',
    name: 'Cap',
    validFrom: '2020-01-01',
    validTo: '2999-12-31',
    precedence: 0,
    scope: { customerKind: 'all', customerIds: [], productKind: 'all', facetValueIds: [] },
    rules: { type: 'rate-cap', percent: 10 },
    ...over,
});
const versions = async (uuid: string) => (await queries.byUuid(ctx, uuid))!.versions;
const publishNew = async (over: Partial<SavePolicyInput> = {}): Promise<string> => {
    const uuid = await service.saveDraft(ctx, input(over), 1);
    await service.publish(ctx, uuid, 1, 1);
    return uuid;
};
const subject = { counterpartyId: 1, facetValues: [{ facetCode: 'category', valueCode: 'bolts' }] };

beforeAll(async () => {
    setEntityIdStrategy(new AutoIncrementIdStrategy(), ENTITIES);
    await createTestSchema(schema);
    db = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        entities: ENTITIES,
        synchronize: true,
    });
    await db.initialize();
    await db.query(TABLES);
    const connection = createTestConnection(db, { lockScope: schema });
    const numbering = { next: async () => String(++numbers).padStart(10, '0') };
    service = new CommercialPolicyService(
        connection,
        numbering as unknown as NumberingService,
        { assertMaySave: async () => undefined } as unknown as PolicyScopeAccess,
    );
    queries = new CommercialPolicyQueryService(connection);
    reader = new CommercialPolicyReadService(connection);
});
afterAll(async () => {
    await db.destroy();
    await dropTestSchema(schema);
});
beforeEach(async () => {
    await db.query(`TRUNCATE commercial_policy, commercial_policy_version, counterparty_group_erp, counterparty,
        partner, partner_counterparty, facet, facet_value, facet_value_translation RESTART IDENTITY`);
    await db.query(`INSERT INTO counterparty_group_erp ("erpId", "parentId", name) VALUES
        ('G1', NULL, 'Root'), ('G2', 'G1', 'Child'), ('G3', NULL, 'Other')`);
    await db.query(`INSERT INTO counterparty ("erpGroupLabel") VALUES ('G2')`);
    await db.query(`INSERT INTO partner (uuid, name) VALUES ('${PARTNER}', 'P1')`);
    await db.query(
        `INSERT INTO partner_counterparty ("partnerId", "counterpartyId") VALUES (1, 1)`,
    );
    await db.query(`INSERT INTO facet (code) VALUES ('category')`);
    await db.query(`INSERT INTO facet_value (code, "facetId") VALUES ('bolts', 1)`);
});

describe('lifecycle', () => {
    it('keeps a published version unchanged and puts an edit into a new draft version', async () => {
        const uuid = await publishNew();
        await service.saveDraft(
            ctx,
            input({ uuid, name: 'Cap 2', rules: { type: 'rate-cap', percent: 20 } }),
            1,
        );
        const [draft, published] = await versions(uuid);
        expect([draft.status, draft.version, published.status]).toEqual(['draft', 2, 'published']);
        expect(published.name).toBe('Cap');
        expect(published.rules).toEqual({ type: 'rate-cap', percent: 10 });
        expect((await reader.priceRules(ctx, subject)).cap?.percent).toBe(10);

        await service.publish(ctx, uuid, 1, 1);
        expect((await versions(uuid)).map(v => v.status)).toEqual(['published', 'retired']);
        expect((await reader.priceRules(ctx, subject)).cap).toEqual({
            percent: 20,
            policy: { number: '0000000001', version: 2 },
        });
    });

    it('stops applying a retired policy and has nothing to publish or retire twice', async () => {
        const uuid = await publishNew();
        await service.retire(ctx, uuid, 1);
        expect((await reader.priceRules(ctx, subject)).cap).toBeNull();
        await expect(service.retire(ctx, uuid, 1)).rejects.toThrow('NOT_PUBLISHED');
        await expect(service.publish(ctx, uuid, 1, 1)).rejects.toThrow('NO_DRAFT');
    });

    it('refuses to publish a period that is already over', async () => {
        const uuid = await service.saveDraft(ctx, input({ validTo: '2020-02-01' }), 1);
        await expect(service.publish(ctx, uuid, 1, 1)).rejects.toThrow('PERIOD_OVER');
    });

    it('lets only one of two concurrent edits of a draft through', async () => {
        const uuid = await service.saveDraft(ctx, input(), 1);
        const results = await Promise.allSettled(
            ['A', 'B'].map(name =>
                service.saveDraft(ctx, input({ uuid, name, expectedRevision: 1 }), 1),
            ),
        );
        expect(results.map(r => r.status).sort()).toEqual(['fulfilled', 'rejected']);
        expect((await versions(uuid))[0].revision).toBe(2);
    });

    it('creates one new version when two editors start from a published policy at once', async () => {
        const uuid = await publishNew();
        const results = await Promise.allSettled(
            ['A', 'B'].map(name => service.saveDraft(ctx, input({ uuid, name }), 1)),
        );
        expect(results.map(r => r.status).sort()).toEqual(['fulfilled', 'rejected']);
        expect((await versions(uuid)).map(v => v.version)).toEqual([2, 1]);
    });
});

describe('stacking', () => {
    it('reaches the price path with its step order and cap once published', async () => {
        const stepOrder = ['special-terms' as const, 'marketing' as const, 'operative' as const];
        const rules = { mode: 'stacking' as const, stepOrder, capPercent: 14 };
        const uuid = await service.saveDraft(ctx, input({ kind: 'compatibility', rules }), 1);
        expect((await reader.priceRules(ctx, subject)).stacking).toBeUndefined();

        await service.publish(ctx, uuid, 1, 1);

        expect(await reader.priceRules(ctx, subject)).toMatchObject({
            stacking: { order: stepOrder },
            cap: { percent: 14 },
        });
    });
});

describe('scope and read port', () => {
    const scope = (customerKind: 'partners' | 'counterparty-groups', ids: string[]) => ({
        customerKind,
        customerIds: ids,
        productKind: 'facet-values' as const,
        facetValueIds: ['1'],
    });

    it('stores server labels and matches a parent group, a partner and a property value', async () => {
        const byGroup = await publishNew({ scope: scope('counterparty-groups', ['G1']) });
        const [version] = await versions(byGroup);
        expect(version.scope.customers.refs).toEqual([{ id: 'G1', label: 'Root' }]);
        expect(version.scope.products.refs[0]).toMatchObject({
            facetCode: 'category',
            valueCode: 'bolts',
        });
        await publishNew({ scope: scope('partners', [PARTNER]) });
        expect(await reader.activeFor(ctx, subject)).toHaveLength(2);
        expect(await reader.activeFor(ctx, { ...subject, counterpartyId: null })).toEqual([]);
        expect(await reader.activeFor(ctx, { ...subject, facetValues: [] })).toEqual([]);
        expect(await reader.activeFor(ctx, { ...subject, at: '2019-01-01' })).toEqual([]);
    });

    it('accepts a group only above a counterparty the narrowed caller lists', async () => {
        const counterparties = {
            visibleIdsSql: async () => ({ sql: '', params: {} }),
            visibleFilteredQb: async () =>
                db.createQueryBuilder().select('c.id').from(`${schema}.counterparty`, 'c'),
        };
        const access = new PolicyScopeAccess(
            createTestConnection(db, { lockScope: schema }),
            {} as never,
            counterparties as never,
        );
        const caller = { userHasPermissions: () => true } as unknown as RequestContext;
        const save = (id: string): Promise<void> =>
            access.assertMaySave(caller, {
                customerKind: 'counterparty-groups',
                customerIds: [id],
                productKind: 'all',
                facetValueIds: [],
            });

        await expect(save('G1')).resolves.toBeUndefined();
        await expect(save('G2')).resolves.toBeUndefined();
        await expect(save('G3')).rejects.toThrow('SCOPE_REFUSED');
    });

    it('refuses an unknown reference', async () => {
        await expect(
            service.saveDraft(ctx, input({ scope: scope('counterparty-groups', ['nope']) }), 1),
        ).rejects.toThrow('customers:unknown');
    });

    it('lists versions of one kind through the shared filter engine', async () => {
        await publishNew({ name: 'Alpha' });
        await service.saveDraft(ctx, input({ name: 'Beta' }), 1);
        await service.saveDraft(
            ctx,
            input({ kind: 'compatibility', rules: { mode: 'largest-benefit' } }),
            1,
        );
        const drafts = await queries.list(ctx, 'limit', {
            filter: { status: { eq: 'draft' } },
        });
        expect(drafts.items.map(v => [v.name, v.enforcement])).toEqual([['Beta', 'applied']]);
        const found = await queries.list(ctx, 'limit', { search: 'alp' });
        expect(found.totalItems).toBe(1);
        const sorted = await queries.list(ctx, 'limit', { take: 1, sort: { number: 'DESC' } });
        expect([sorted.items[0].name, sorted.totalItems]).toEqual(['Beta', 2]);
    });
});
