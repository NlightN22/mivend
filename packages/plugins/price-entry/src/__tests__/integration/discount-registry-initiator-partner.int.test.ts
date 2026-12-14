import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';
import {
    createTestConnection,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testRequestContext,
    testSchemaOptions,
} from 'shared';

import { DiscountRegistryService } from '../../discount-registry.service';
import {
    TestCounterparty,
    TestPartner,
    TestPartnerCounterparty,
    TestRegistryEntry,
    mapEntity,
    sequentialNumbering,
} from './discount-registry-harness';

const { schema, extra } = testSchemaOptions('price_entry_registry_initiator_partner');
const ctx = testRequestContext;
const WHOLESALE = 'price-type-wholesale';
const day = (n: number): Date => new Date(Date.now() + n * 24 * 60 * 60 * 1000);
const iso = (n: number): string => day(n).toISOString().slice(0, 10);

let dataSource: DataSource;
let service: DiscountRegistryService;
const ids: Record<string, number> = {};

const file = (counterpartyIds: string[], initiator: { administratorId: string; name: string }) =>
    service.createFromRequest(ctx, {
        priceTypeCode: WHOLESALE,
        facetCode: null,
        facetValueCode: null,
        percent: 5,
        validFrom: day(0),
        validTo: day(30),
        justification: 'why',
        counterpartyIds,
        initiator,
    });
const numbers = async (filter: object, sort?: object): Promise<string[]> =>
    (
        await service.findAllPaginated(ctx, {
            allowedPriceTypeCodes: [WHOLESALE],
            filter: filter as never,
            sort: sort as never,
        })
    ).items.map(i => i.number);

beforeAll(async () => {
    await createTestSchema(schema);
    dataSource = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        entities: [TestRegistryEntry, TestCounterparty, TestPartner, TestPartnerCounterparty],
        synchronize: true,
    });
    await dataSource.initialize();
    service = new DiscountRegistryService(
        mapEntity(createTestConnection(dataSource)),
        sequentialNumbering(),
    );
    const cp = dataSource.getRepository(TestCounterparty);
    const partner = dataSource.getRepository(TestPartner);
    const link = dataSource.getRepository(TestPartnerCounterparty);
    for (const name of ['c-a1', 'c-a2', 'c-b', 'c-free', 'c-ended', 'c-future']) {
        ids[name] = (await cp.save({ shortName: name, legalName: `Legal ${name}` })).id;
    }
    ids.partnerA = (await partner.save({ name: 'partner-a' })).id;
    ids.partnerB = (await partner.save({ name: 'partner-b' })).id;
    ids.retired = (
        await partner.save({ name: 'partner-old', retiredIntoPartnerId: ids.partnerA })
    ).id;
    const open = (counterpartyId: number, partnerId: number, validTo: string | null = null) =>
        link.save({ counterpartyId, partnerId, validFrom: iso(-100), validTo });
    await open(ids['c-a1'], ids.partnerA);
    await open(ids['c-a2'], ids.partnerA);
    await open(ids['c-b'], ids.partnerB);
    await open(ids['c-ended'], ids.partnerB, iso(-1));
    await link.save({
        counterpartyId: ids['c-future'],
        partnerId: ids.partnerB,
        validFrom: iso(10),
        validTo: null,
    });
    await open(ids['c-free'], ids.retired);
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

describe('who filed it and the partner of the named customers (real Postgres)', () => {
    const maria = { administratorId: '11', name: 'Maria Manager' };
    const oleg = { administratorId: '12', name: 'Oleg Manager' };
    let both = '';
    let onlyA = '';
    let companyWide = '';

    beforeAll(async () => {
        both = (await file([String(ids['c-a1']), String(ids['c-b'])], maria)).number;
        onlyA = (await file([String(ids['c-a1']), String(ids['c-a2'])], oleg)).number;
        companyWide = (await file([], oleg)).number;
    });

    it('snapshots the initiator and each partner once, from the links valid today', async () => {
        const rows = await dataSource.getRepository(TestRegistryEntry).find();
        const byNumber = new Map(rows.map(r => [r.number, r]));
        expect(byNumber.get(both)).toMatchObject({
            initiatorAdministratorId: '11',
            initiatorName: 'Maria Manager',
            partnerIds: [String(ids.partnerA), String(ids.partnerB)],
            partnerNames: 'partner-a, partner-b',
        });
        expect(byNumber.get(onlyA)?.partnerIds).toEqual([String(ids.partnerA)]);
        expect(byNumber.get(companyWide)).toMatchObject({ partnerIds: null, partnerNames: null });
    });

    it('ignores ended, future and retired links', async () => {
        const entry = await file(
            [String(ids['c-ended']), String(ids['c-future']), String(ids['c-free'])],
            maria,
        );
        expect(entry.partnerIds).toBeNull();
    });

    it('filters by initiator, including the exclusion', async () => {
        expect(await numbers({ initiator: { in: ['11'] } })).toContain(both);
        expect((await numbers({ initiator: { in: ['12'] } })).sort()).toEqual(
            [onlyA, companyWide].sort(),
        );
        expect(await numbers({ initiator: { notIn: ['11', '12'] } })).toEqual([]);
    });

    it('filters by partner: a request matches when any of its partners is picked', async () => {
        expect((await numbers({ partner: { in: [String(ids.partnerA)] } })).sort()).toEqual(
            [both, onlyA].sort(),
        );
        expect(await numbers({ partner: { in: [String(ids.partnerB)] } })).toEqual([both]);
        expect(await numbers({ partner: { notIn: [String(ids.partnerB)] } })).not.toContain(both);
    });

    it('sorts by the snapshot names', async () => {
        const byPartner = await numbers(
            { partner: { in: [String(ids.partnerA)] } },
            { partnerName: 'DESC' },
        );
        expect(byPartner).toEqual([both, onlyA]);
        const byInitiator = await numbers(
            { initiator: { in: ['11', '12'] } },
            { initiatorName: 'ASC' },
        );
        expect(byInitiator.slice(-2).sort()).toEqual([onlyA, companyWide].sort());
    });

    it('refuses hostile filter input without running it', async () => {
        await expect(numbers({ partner: { in: "1'; DROP TABLE partner; --" } })).rejects.toThrow();
        await expect(numbers({ initiator: { contains: 'x' } })).rejects.toThrow(/operator/i);
        await expect(numbers({ partner: { eq: '1' } })).rejects.toThrow(/operator/i);
        await expect(numbers({ 'partnerIds; --': { in: ['1'] } })).rejects.toThrow();
        expect(await numbers({ partner: { in: ["1' OR '1'='1"] } })).toEqual([]);
        expect(await dataSource.getRepository(TestPartner).count()).toBe(3);
    });
});
