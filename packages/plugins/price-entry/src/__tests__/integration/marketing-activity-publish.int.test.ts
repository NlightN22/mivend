import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';
import { AutoIncrementIdStrategy } from '@vendure/core';
import { setEntityIdStrategy } from '@vendure/core/dist/entity/set-entity-id-strategy';
import {
    createTestConnection,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testRequestContext,
    testSchemaOptions,
} from 'shared';

import { DiscountRegistryEntry } from '../../../index';
import { DiscountRegistryService } from '../../discount-registry.service';
import { MarketingActivity } from '../../marketing-activity.entity';
import { MarketingActivityMechanic } from '../../marketing-activity-mechanic.entity';
import { MarketingActivityResultsService } from '../../marketing-activity-results.service';
import { MarketingActivityService } from '../../marketing-activity.service';

const ctx = {
    ...testRequestContext,
    channel: { defaultCurrencyCode: 'RUB' },
} as typeof testRequestContext;

const ENTITIES = [DiscountRegistryEntry, MarketingActivity, MarketingActivityMechanic];
const { schema, extra } = testSchemaOptions('marketing_activity_publish');
const ALLOWED = ['price-type-wholesale'];
const day = (n: number): Date => new Date(Date.now() + n * 86_400_000);

let dataSource: DataSource;
let service: MarketingActivityService;
let seq = 0;

async function activity(
    status: DiscountRegistryEntry['status'],
    published = false,
    priceTypeCode = 'price-type-wholesale',
): Promise<MarketingActivity> {
    const n = ++seq;
    const entry = await dataSource.getRepository(DiscountRegistryEntry).save(
        new DiscountRegistryEntry({
            number: String(2000000000 + n),
            status,
            priceTypeCode,
            percent: 7,
            validFrom: day(-1),
            validTo: day(30),
            counterpartyIds: null,
        } as never),
    );
    const activity = await dataSource.getRepository(MarketingActivity).save(
        new MarketingActivity({
            number: String(3000000000 + n),
            title: 'Spring',
            kind: 'discount',
            periodFrom: day(-1),
            periodTo: day(30),
            scope: 'all',
            grantRequestId: String(n),
            registryEntryId: Number(entry.id),
            createdBy: 'manager-1',
            publishedToClient: published,
        }),
    );
    await dataSource.getRepository(MarketingActivityMechanic).save(
        new MarketingActivityMechanic({
            activityId: Number(activity.id),
            registryEntryId: Number(entry.id),
            position: 0,
        }),
    );
    return activity;
}

beforeAll(async () => {
    setEntityIdStrategy(new AutoIncrementIdStrategy(), ENTITIES);
    await createTestSchema(schema);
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
    const numbering = { next: async () => '1' } as never;
    service = new MarketingActivityService(
        connection,
        numbering,
        {} as never,
        new DiscountRegistryService(connection, numbering),
        {
            apply: async (_c: unknown, _k: unknown, input: object) => ({
                ...input,
                template: null,
            }),
        } as never,
    );
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

beforeEach(async () => {
    await dataSource.query(
        `TRUNCATE marketing_activity, marketing_activity_mechanic, discount_registry_entry RESTART IDENTITY CASCADE`,
    );
});

describe('MarketingActivityService.setPublished', () => {
    it('refuses to publish before the approval is settled', async () => {
        const row = await activity('pending');
        await expect(service.setPublished(ctx, row.id, true, ALLOWED)).rejects.toThrow(/settled/);
        expect(
            (await dataSource.getRepository(MarketingActivity).findOneByOrFail({ id: row.id }))
                .publishedToClient,
        ).toBe(false);
    });

    it('publishes a settled activity idempotently and always withdraws', async () => {
        const row = await activity('materialized');
        expect((await service.setPublished(ctx, row.id, true, ALLOWED)).publishedToClient).toBe(
            true,
        );
        expect((await service.setPublished(ctx, row.id, true, ALLOWED)).publishedToClient).toBe(
            true,
        );
        expect((await service.setPublished(ctx, row.id, false, ALLOWED)).publishedToClient).toBe(
            false,
        );
        const stale = await activity('rejected', true);
        expect((await service.setPublished(ctx, stale.id, false, ALLOWED)).publishedToClient).toBe(
            false,
        );
    });

    it('does not reach an activity of a price type the staff member cannot see', async () => {
        const row = await activity('materialized', false, 'price-type-confidential');
        await expect(service.setPublished(ctx, row.id, true, ALLOWED)).rejects.toThrow();
        await expect(service.setPublished(ctx, 99999, true, ALLOWED)).rejects.toThrow();
    });

    it('survives two concurrent publishers', async () => {
        const row = await activity('materialized');
        const results = await Promise.all([
            service.setPublished(ctx, row.id, true, ALLOWED),
            service.setPublished(ctx, row.id, true, ALLOWED),
        ]);
        expect(results.map(r => r.publishedToClient)).toEqual([true, true]);
    });
});

describe('MarketingActivityResultsService', () => {
    it('reads the status and the price type visibility from the stored rows', async () => {
        const turnover = { turnover: async () => [] } as never;
        const results = new MarketingActivityResultsService(
            createTestConnection(dataSource),
            service,
            turnover,
        );
        const pending = await activity('pending');
        const hidden = await activity('materialized', false, 'price-type-confidential');
        const applied = await activity('materialized');

        expect((await results.results(ctx, pending.id, ALLOWED)).state).toBe('not-approved');
        expect((await results.results(ctx, applied.id, ALLOWED)).state).toBe('unavailable');
        await expect(results.results(ctx, hidden.id, ALLOWED)).rejects.toThrow();
    });
});
