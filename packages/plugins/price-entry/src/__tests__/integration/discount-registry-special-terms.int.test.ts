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
    TestRegistryEntry,
    mapEntity,
    sequentialNumbering,
} from './discount-registry-harness';

const { schema, extra } = testSchemaOptions('price_entry_registry_special_terms');
const ctx = testRequestContext;
const WHOLESALE = 'price-type-wholesale';
const HIDDEN = 'price-type-confidential';
const day = (n: number): Date => new Date(Date.now() + n * 24 * 60 * 60 * 1000);

let dataSource: DataSource;
let service: DiscountRegistryService;

const numbers = async (
    options: Parameters<DiscountRegistryService['findAllPaginated']>[1],
): Promise<string[]> =>
    (await service.findAllPaginated(ctx, { allowedPriceTypeCodes: [WHOLESALE], ...options })).items
        .map(i => i.number)
        .sort();
const where = (filter: object): Parameters<DiscountRegistryService['findAllPaginated']>[1] => ({
    filter: filter as never,
});

beforeAll(async () => {
    await createTestSchema(schema);
    dataSource = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        entities: [TestRegistryEntry, TestCounterparty],
        synchronize: true,
    });
    await dataSource.initialize();
    service = new DiscountRegistryService(
        mapEntity(createTestConnection(dataSource)),
        sequentialNumbering(),
    );
    const base = {
        priceTypeCode: WHOLESALE,
        status: 'pending',
        validFrom: day(-1),
        validTo: day(60),
        percent: 5,
    };
    const save = (over: Partial<TestRegistryEntry>): Promise<TestRegistryEntry> =>
        dataSource.getRepository(TestRegistryEntry).save({ ...base, ...over });
    await save({
        number: '1000000001',
        title: 'Spring volume',
        contractCommitmentId: 7,
        contractNumber: '2000000005',
        commitmentNumber: '1000000001',
    });
    await save({
        number: '1000000002',
        title: 'Autumn terms',
        commitmentExceptionReason: 'framework not signed yet',
    });
    await save({
        number: '1000000003',
        title: null,
        allowsBelowFloor: true,
        contractCommitmentId: 8,
        contractNumber: '2000000006',
        commitmentNumber: '1000000002',
    });
    await save({ number: '1000000004', priceTypeCode: HIDDEN, title: 'Spring hidden' });
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

describe('the special terms fields of the registry (real Postgres)', () => {
    it('files the card of a request into the row', async () => {
        const entry = await service.createFromRequest(ctx, {
            number: '1000000099',
            priceTypeCode: WHOLESALE,
            facetCode: null,
            facetValueCode: null,
            percent: 7,
            validFrom: day(0),
            validTo: day(30),
            justification: 'why',
            counterpartyIds: null,
            title: 'Winter',
            contractCommitmentId: 9,
            contractNumber: '2000000007',
            commitmentNumber: '1000000009',
            commitmentExceptionReason: null,
            allowsBelowFloor: true,
        });
        expect(entry).toMatchObject({
            title: 'Winter',
            contractCommitmentId: 9,
            contractNumber: '2000000007',
            commitmentNumber: '1000000009',
            allowsBelowFloor: true,
        });
        await dataSource.getRepository(TestRegistryEntry).delete({ number: entry.number });
    });

    it('keeps the funding shares of a request and leaves them null when absent', async () => {
        const base = {
            priceTypeCode: WHOLESALE,
            facetCode: null,
            facetValueCode: null,
            percent: 7,
            validFrom: day(0),
            validTo: day(30),
            justification: 'why',
            counterpartyIds: null,
        };
        const funded = await service.createFromRequest(ctx, {
            ...base,
            number: '1000000097',
            fundingOwnPercent: 30,
            fundingSupplierPercent: 70,
        });
        const plain = await service.createFromRequest(ctx, { ...base, number: '1000000098' });
        const rows = await dataSource
            .getRepository(TestRegistryEntry)
            .find({ where: [{ number: funded.number }, { number: plain.number }] });
        const byNumber = new Map(rows.map(r => [r.number, r]));
        expect(Number(byNumber.get('1000000097')?.fundingOwnPercent)).toBe(30);
        expect(Number(byNumber.get('1000000097')?.fundingSupplierPercent)).toBe(70);
        expect(byNumber.get('1000000098')?.fundingOwnPercent).toBeNull();
        expect(byNumber.get('1000000098')?.fundingSupplierPercent).toBeNull();
        await dataSource
            .getRepository(TestRegistryEntry)
            .delete([{ number: '1000000097' }, { number: '1000000098' }]);
    });

    it('filters by title text, contract and commitment number', async () => {
        expect(await numbers(where({ title: { contains: 'spring' } }))).toEqual(['1000000001']);
        expect(await numbers(where({ contract: { eq: '2000000005' } }))).toEqual(['1000000001']);
        expect(await numbers(where({ commitment: { eq: '1000000002' } }))).toEqual(['1000000003']);
    });

    it('filters rows with and without a commitment link, and the below-floor ask', async () => {
        expect(await numbers(where({ hasCommitment: { eq: true } }))).toEqual([
            '1000000001',
            '1000000003',
        ]);
        expect(await numbers(where({ hasCommitment: { eq: false } }))).toEqual(['1000000002']);
        expect(await numbers(where({ belowFloor: { eq: true } }))).toEqual(['1000000003']);
    });

    it('sorts by title and by contract', async () => {
        const sorted = async (sort: object): Promise<string[]> =>
            (
                await service.findAllPaginated(ctx, {
                    allowedPriceTypeCodes: [WHOLESALE],
                    sort: sort as never,
                })
            ).items.map(i => i.number);
        expect((await sorted({ title: 'ASC' }))[0]).toBe('1000000002');
        expect((await sorted({ contract: 'DESC' }))[0]).toBe('1000000003');
    });

    it('filters and sorts by the kind of benefit', async () => {
        await dataSource
            .getRepository(TestRegistryEntry)
            .update({ number: '1000000002' }, { benefitType: 'fixed-price' });
        expect(await numbers(where({ benefitType: { in: ['fixed-price'] } }))).toEqual([
            '1000000002',
        ]);
        expect(await numbers(where({ benefitType: { notIn: ['fixed-price'] } }))).toEqual([
            '1000000001',
            '1000000003',
        ]);
        const sorted = await service.findAllPaginated(ctx, {
            allowedPriceTypeCodes: [WHOLESALE],
            sort: { benefitType: 'DESC' } as never,
        });
        expect(sorted.items[0]?.number).toBe('1000000002');
    });

    it('searches the title', async () => {
        expect(await numbers({ search: 'autumn' })).toEqual(['1000000002']);
    });

    it('reads one row only inside the visible price types', async () => {
        const [row] = await dataSource
            .getRepository(TestRegistryEntry)
            .find({ where: { number: '1000000001' } });
        const [hidden] = await dataSource
            .getRepository(TestRegistryEntry)
            .find({ where: { number: '1000000004' } });
        expect((await service.findVisibleById(ctx, row.id, [WHOLESALE]))?.title).toBe(
            'Spring volume',
        );
        expect(await service.findVisibleById(ctx, hidden.id, [WHOLESALE])).toBeNull();
        expect(await service.findVisibleById(ctx, 9999, [WHOLESALE])).toBeNull();
    });
});
