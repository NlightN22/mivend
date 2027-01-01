import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { Column, DataSource, Entity, PrimaryGeneratedColumn } from 'typeorm';
import type { RequestContext } from '@vendure/core';
import {
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
    createTestConnection,
} from 'shared';
import { TradingPointService } from '../../trading-point.service';

@Entity('customer')
class TestCustomer {
    @PrimaryGeneratedColumn('increment') id!: number;
    @Column({ type: 'varchar', nullable: true }) customFieldsCounterpartyid!: string | null;
}

@Entity('counterparty')
class TestCounterparty {
    @PrimaryGeneratedColumn('increment') id!: number;
    @Column({ type: 'boolean', default: true }) isActive!: boolean;
}

@Entity('partner_counterparty')
class TestLink {
    @PrimaryGeneratedColumn('increment') id!: number;
    @Column({ type: 'int' }) partnerId!: number;
    @Column({ type: 'int' }) counterpartyId!: number;
    @Column({ type: 'date' }) validFrom!: string;
    @Column({ type: 'date', nullable: true }) validTo!: string | null;
}

@Entity('partner_site')
class TestSiteLink {
    @PrimaryGeneratedColumn('increment') id!: number;
    @Column({ type: 'int' }) partnerId!: number;
    @Column({ type: 'int' }) siteId!: number;
    @Column({ type: 'date' }) validFrom!: string;
    @Column({ type: 'date', nullable: true }) validTo!: string | null;
}

@Entity('trading_point')
class TestTradingPoint {
    @PrimaryGeneratedColumn('increment') id!: number;
    @Column({ type: 'int' }) counterpartyId!: number;
    @Column({ type: 'varchar', default: 'Address 1' }) address!: string;
    @Column({ type: 'boolean', default: true }) isActive!: boolean;
    @Column({ type: 'varchar', default: 'active' }) customerStatus!: string;
}

const { schema, extra } = testSchemaOptions('trading_point_set_preferred');
const ctx = {} as RequestContext;
const update = vi.fn();
const acting = { get: vi.fn(), setTradingPoint: vi.fn() };
let dataSource: DataSource;
let service: TradingPointService;
let customerId: number;

beforeAll(async () => {
    await createTestSchema(schema);
    dataSource = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        entities: [TestCustomer, TestTradingPoint, TestCounterparty, TestLink, TestSiteLink],
        synchronize: true,
    });
    await dataSource.initialize();
    service = new TradingPointService(
        createTestConnection(dataSource),
        { update } as never,
        {} as never,
        {} as never,
        {} as never,
        { bump: async () => 1 } as never,
        acting as never,
    );
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

beforeEach(async () => {
    update.mockReset();
    acting.get.mockReset().mockResolvedValue(null);
    acting.setTradingPoint.mockReset();
    await dataSource.getRepository(TestTradingPoint).clear();
    await dataSource.getRepository(TestCustomer).clear();
    await dataSource.query(
        'TRUNCATE partner_counterparty, partner_site, counterparty RESTART IDENTITY CASCADE',
    );
    for (const [id, partner] of [
        [1, 10],
        [2, 10],
        [3, 20],
    ] as const) {
        await dataSource.getRepository(TestCounterparty).save({ id });
        await dataSource
            .getRepository(TestLink)
            .save({ partnerId: partner, counterpartyId: id, validFrom: '2020-01-01' });
    }
    customerId = (
        await dataSource.getRepository(TestCustomer).save({ customFieldsCounterpartyid: '1' })
    ).id;
});

async function point(patch: Partial<TestTradingPoint> = {}): Promise<number> {
    const tp = await dataSource
        .getRepository(TestTradingPoint)
        .save({ counterpartyId: 1, ...patch });
    return tp.id;
}

describe('TradingPointService.setPreferred (real Postgres)', () => {
    it("accepts an active, visible point of the customer's counterparty", async () => {
        await service.setPreferred(ctx, customerId, await point());
        expect(update).toHaveBeenCalledTimes(1);
    });

    it('accepts a site of another counterparty of the same partner', async () => {
        await service.setPreferred(ctx, customerId, await point({ counterpartyId: 2 }));
        expect(update).toHaveBeenCalledTimes(1);
    });

    it('rejects a site of a counterparty that has left the partner', async () => {
        await dataSource
            .getRepository(TestLink)
            .update({ counterpartyId: 2 }, { validTo: '2021-01-01' });
        await expect(
            service.setPreferred(ctx, customerId, await point({ counterpartyId: 2 })),
        ).rejects.toThrow('TradingPoint not found or access denied');
    });

    it.each([
        ['another partner', { counterpartyId: 3 }],
        ['inactive', { isActive: false }],
        ['hidden by the customer', { customerStatus: 'hidden' }],
        ['without an address', { address: '' }],
    ])('rejects a point of %s', async (_label, patch) => {
        await expect(service.setPreferred(ctx, customerId, await point(patch))).rejects.toThrow(
            'TradingPoint not found or access denied',
        );
        expect(update).not.toHaveBeenCalled();
    });

    it('rejects any point for a customer without a counterparty', async () => {
        const orphan = await dataSource
            .getRepository(TestCustomer)
            .save({ customFieldsCounterpartyid: null });
        await expect(service.setPreferred(ctx, orphan.id, await point())).rejects.toThrow();
    });

    it('rejects a site whose partner link has ended', async () => {
        const siteId = await point({ counterpartyId: 3 });
        await dataSource
            .getRepository(TestSiteLink)
            .save({ partnerId: 10, siteId, validFrom: '2020-01-01', validTo: '2021-01-01' });
        await expect(service.setPreferred(ctx, customerId, siteId)).rejects.toThrow(
            'TradingPoint not found or access denied',
        );
        expect(update).not.toHaveBeenCalled();
    });

    it('accepts a partner site of another counterparty while its link is open', async () => {
        const siteId = await point({ counterpartyId: 3 });
        await dataSource
            .getRepository(TestSiteLink)
            .save({ partnerId: 10, siteId, validFrom: '2020-01-01' });
        await service.setPreferred(ctx, customerId, siteId);
        expect(update).toHaveBeenCalledTimes(1);
    });

    it('while acting as a customer stores the point in the acting context, not on the customer', async () => {
        acting.get.mockResolvedValue({ customerId });
        const id = await point();
        await service.setPreferred(ctx, customerId, id);
        expect(acting.setTradingPoint).toHaveBeenCalledWith(ctx, String(id));
        expect(update).not.toHaveBeenCalled();
    });

    it('does not touch the acting context for a point that is refused', async () => {
        acting.get.mockResolvedValue({ customerId });
        await expect(
            service.setPreferred(ctx, customerId, await point({ counterpartyId: 3 })),
        ).rejects.toThrow();
        expect(acting.setTradingPoint).not.toHaveBeenCalled();
    });
});
