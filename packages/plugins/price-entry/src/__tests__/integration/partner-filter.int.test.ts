import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';
import { AutoIncrementIdStrategy } from '@vendure/core';
import { setEntityIdStrategy } from '@vendure/core/dist/entity/set-entity-id-strategy';
import { AccessScopeService } from '@mivend/plugin-access-control';
import { Counterparty } from '@mivend/plugin-counterparty';
import { Partner, PartnerCounterparty } from '@mivend/plugin-partners';
import {
    createTestConnection,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testRequestContext as ctx,
    testSchemaOptions,
} from 'shared';

import { DiscountRegistryEntry } from '../../../index';
import { DiscountRegistryService } from '../../discount-registry.service';
import { MarketingActivity } from '../../marketing-activity.entity';
import { MarketingActivityMechanic } from '../../marketing-activity-mechanic.entity';
import { MarketingActivityService } from '../../marketing-activity.service';
import { PartnerCounterpartyScopeService } from '../../partner-counterparty-scope.service';

const ENTITIES = [
    Counterparty,
    Partner,
    PartnerCounterparty,
    DiscountRegistryEntry,
    MarketingActivity,
    MarketingActivityMechanic,
];
const { schema, extra } = testSchemaOptions('price_entry_partner_filter');
const TYPE = 'price-type-wholesale';
const day = (n: number): Date => new Date(Date.now() + n * 86_400_000);
const iso = (n: number): string => day(n).toISOString().slice(0, 10);

let dataSource: DataSource;
let registry: DiscountRegistryService;
let marketing: MarketingActivityService;
let branch: string | null = null;
let owner: string | null = null;
let scope: PartnerCounterpartyScopeService;
const ids: Record<string, number> = {};
let sequence = 500;

async function file(title: string, counterparties: string[]): Promise<void> {
    const counterpartyIds = counterparties.map(name => String(ids[name]));
    const entry = await registry.createFromRequest(ctx, {
        priceTypeCode: TYPE,
        facetCode: null,
        facetValueCode: null,
        percent: 5,
        validFrom: day(0),
        validTo: day(60),
        justification: 'why',
        counterpartyIds: counterpartyIds.length ? counterpartyIds : null,
        title,
    });
    await dataSource.getRepository(MarketingActivity).save(
        new MarketingActivity({
            number: String(++sequence),
            title,
            goal: null,
            budget: null,
            kind: 'discount',
            periodFrom: day(0),
            periodTo: day(60),
            scope: counterpartyIds.length ? 'customers' : 'all',
            grantRequestId: title,
            registryEntryId: Number(entry.id),
            createdBy: 'manager-1',
            publishedToClient: false,
        }),
    );
}

async function activities(filter: object) {
    const page = await marketing.findAllPaginated(ctx, { filter: filter as never }, [TYPE], qb =>
        scope.narrow(ctx, qb, filter as never, 'current'),
    );
    await scope.nameRows(ctx, page.items);
    return page;
}
const titles = async (filter: object): Promise<string[]> =>
    (await activities(filter)).items.map(i => i.title).sort();
const terms = async (filter: object): Promise<(string | null)[]> =>
    (
        await registry.findAllPaginated(ctx, {
            allowedPriceTypeCodes: [TYPE],
            filter: filter as never,
            narrow: qb => scope.narrow(ctx, qb, filter as never, 'any'),
        })
    ).items
        .map(i => i.title)
        .sort();
const of = (name: string) => ({ partner: { in: [String(ids[name])] } });

beforeAll(async () => {
    setEntityIdStrategy(new AutoIncrementIdStrategy(), ENTITIES);
    await createTestSchema(schema);
    const bootstrap = new DataSource({ type: 'postgres', ...testDataSourceConnectionOptions() });
    await bootstrap.initialize();
    await bootstrap.query('SELECT pg_advisory_lock(470001)');
    await bootstrap.query('CREATE EXTENSION IF NOT EXISTS btree_gist SCHEMA public');
    await bootstrap.query('SELECT pg_advisory_unlock(470001)');
    await bootstrap.destroy();
    dataSource = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        entities: ENTITIES,
        synchronize: true,
    });
    await dataSource.initialize();
    const connection = createTestConnection(dataSource);
    const numbering = { next: async () => String(++sequence) } as never;
    registry = new DiscountRegistryService(connection, numbering);
    marketing = new MarketingActivityService(
        connection,
        numbering,
        {} as never,
        registry,
        {} as never,
    );
    await dataSource.query(
        `CREATE TABLE counterparty_team_member ("counterpartyId" text, "administratorId" text)`,
    );
    const access = Object.assign(Object.create(AccessScopeService.prototype), {
        resolveCounterpartyScope: async () => {
            if (owner) return { kind: 'own', administratorId: owner };
            return branch ? { kind: 'department', branchId: branch } : { kind: 'all' };
        },
    }) as AccessScopeService;
    scope = new PartnerCounterpartyScopeService(connection, access);

    const partners = dataSource.getRepository(Partner);
    for (const [name, number] of [
        ['partner-a', '1001'],
        ['partner-b', '1002'],
    ]) {
        ids[name] = Number((await partners.save(new Partner({ name, number } as never))).id);
    }
    // 'same-name' belongs to partner-b and shares its short name with a counterparty of partner-a.
    for (const [key, shortName, branchId] of [
        ['a1', 'same-name', 'branch-a'],
        ['a2', 'cp-a2', 'branch-b'],
        ['b1', 'same-name', 'branch-a'],
        ['moved', 'cp-moved', 'branch-a'],
    ]) {
        const saved = await dataSource.getRepository(Counterparty).save(
            new Counterparty({
                erpId: key,
                legalName: key,
                shortName,
                branchId,
                assignedManagerId: key === 'a2' ? 'admin-2' : 'admin-1',
                isActive: true,
            } as never),
        );
        ids[key] = Number(saved.id);
    }
    const link = (cp: string, partner: string, from: number, to: number | null = null) =>
        dataSource.getRepository(PartnerCounterparty).save({
            counterpartyId: ids[cp],
            partnerId: ids[partner],
            validFrom: iso(from),
            validTo: to === null ? null : iso(to),
        } as never);
    await link('a1', 'partner-a', -100);
    await link('a2', 'partner-a', -100);
    await link('b1', 'partner-b', -100);
    await link('moved', 'partner-a', -100, -10);
    await link('moved', 'partner-b', -10);

    await file('of-a1', ['a1']);
    await file('of-a2', ['a2']);
    await file('of-b', ['b1']);
    await file('of-moved', ['moved']);
    await file('company-wide', []);
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

describe('marketing activities by partner (real Postgres)', () => {
    it('returns only the activities of the partner counterparties, by the current link', async () => {
        branch = null;
        expect(await titles(of('partner-a'))).toEqual(['of-a1', 'of-a2']);
        expect(await titles(of('partner-b'))).toEqual(['of-b', 'of-moved']);
        expect((await activities({ ...of('partner-a') })).totalItems).toBe(2);
    });

    it('combines with other filters and names the current partners on the rows', async () => {
        branch = null;
        const page = await activities({ _and: [of('partner-a'), { title: { eq: 'of-a2' } }] });
        expect(page.items.map(i => [i.title, i.partnerNames])).toEqual([['of-a2', 'partner-a']]);
        expect((await titles({ partner: { notIn: [String(ids['partner-a'])] } })).sort()).toEqual([
            'company-wide',
            'of-b',
            'of-moved',
        ]);
    });

    it('matches only through counterparties the caller may see, also inside _and', async () => {
        branch = 'branch-a';
        expect(await titles(of('partner-a'))).toEqual(['of-a1']);
        expect(await titles({ _and: [of('partner-a')] })).toEqual(['of-a1']);
        expect((await activities(of('partner-a'))).totalItems).toBe(1);
        const all = await activities({});
        expect(all.items.find(i => i.title === 'of-a2')?.partnerNames).toBeNull();
    });

    it('applies the own-customers scope inside the partner match', async () => {
        owner = 'admin-2';
        expect(await titles(of('partner-a'))).toEqual(['of-a2']);
        expect(await titles(of('partner-b'))).toEqual([]);
        owner = null;
    });

    it('refuses hostile input and unknown operators', async () => {
        branch = 'branch-a';
        const hostile = '1) OR 1=1; DROP TABLE marketing_activity; --';
        expect(await titles({ partner: { in: [hostile] } })).toEqual([]);
        await expect(activities({ partner: { contains: 'a' } })).rejects.toThrow(/operator/);
        await expect(
            activities({ partner: { in: Array.from({ length: 101 }, (_, i) => String(i)) } }),
        ).rejects.toThrow(/At most/);
        branch = null;
        expect((await activities({})).totalItems).toBe(5);
    });
});

describe('special terms by partner, cut by counterparty rights (real Postgres)', () => {
    it('keeps the filing snapshot but hides what names only unseen counterparties of the partner', async () => {
        branch = null;
        expect(await terms(of('partner-a'))).toEqual(['of-a1', 'of-a2']);
        branch = 'branch-a';
        expect(await terms(of('partner-a'))).toEqual(['of-a1']);
        expect(await terms(of('partner-b'))).toEqual(['of-b', 'of-moved']);
    });
});
