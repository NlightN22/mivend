import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';
import { AutoIncrementIdStrategy } from '@vendure/core';
import { setEntityIdStrategy } from '@vendure/core/dist/entity/set-entity-id-strategy';
import { Counterparty, CounterpartyGroupErp } from '@mivend/plugin-counterparty';
import {
    SalesChannel,
    Territory,
    TerritoryCounterpartyProduct,
    TerritoryMember,
    TerritoryRangeChange,
    TerritoryRangeChangeService,
} from '@mivend/plugin-territories';
import {
    createTestConnection,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testRequestContext,
    testSchemaOptions,
    withAggregateLock,
} from 'shared';

import { SalesPlanCancellation } from '../../entities/sales-plan-cancellation.entity';
import { SalesPlan } from '../../entities/sales-plan.entity';
import { SalesPlanVersion } from '../../entities/sales-plan-version.entity';
import { SalesPlanRangeAckService } from '../../sales-plan-range-ack.service';
import { RANGE_CHANGES_NOT_ACKNOWLEDGED } from '../../range-change-ack.rules';
import { planLockKey } from '../../sales-plan.service';

// Real Postgres: the read of pending changes, the refusal, the stored acknowledgement and the plan lock around them.
const { schema, extra } = testSchemaOptions('sales_plan_range_ack');
const ENTITIES = [
    SalesPlanCancellation,
    SalesChannel,
    Territory,
    TerritoryMember,
    TerritoryCounterpartyProduct,
    TerritoryRangeChange,
    Counterparty,
    CounterpartyGroupErp,
    SalesPlan,
    SalesPlanVersion,
];
// A new context per test: the service remembers what it read per request, and plan ids restart with the tables.
let ctx: typeof testRequestContext;
let dataSource: DataSource;
let connection: ReturnType<typeof createTestConnection>;
let service: SalesPlanRangeAckService;
let plan: SalesPlan;
let version: SalesPlanVersion;
let changes: string[];

async function installExtension(): Promise<void> {
    const bootstrap = new DataSource({ type: 'postgres', ...testDataSourceConnectionOptions() });
    await bootstrap.initialize();
    const runner = bootstrap.createQueryRunner();
    try {
        await runner.query('SELECT pg_advisory_lock(446001)');
        await runner.query('CREATE EXTENSION IF NOT EXISTS btree_gist SCHEMA public');
        await runner.query('SELECT pg_advisory_unlock(446001)');
    } finally {
        await runner.release();
        await bootstrap.destroy();
    }
}

const territory = async (type: string): Promise<number> =>
    Number(
        (
            await dataSource.query(
                `INSERT INTO "territory" ("uuid", "name", "departmentErpId", "channelId", "headAdministratorId", "type")
                 VALUES (gen_random_uuid(), $1, 'dept-1', 1, '1', $2) RETURNING id`,
                [`T ${type}`, type],
            )
        )[0].id,
    );

// One product territory that took the customer's product, recorded as a change.
async function recordChange(
    primaryId: number,
    counterpartyId: number,
    from: string,
): Promise<string> {
    const productTerritory = await territory('product');
    const productId = Number(
        (
            await dataSource.query(
                `INSERT INTO "product" ("customFieldsExternalid") VALUES ($1) RETURNING id`,
                [`p-${productTerritory}`],
            )
        )[0].id,
    );
    await dataSource.query(
        `INSERT INTO "territory_member" ("uuid", "territoryId", "counterpartyId", "channelId", "kind", "validFrom")
         VALUES (gen_random_uuid(), $1, $2, 1, 'primary', '2026-01-01') ON CONFLICT DO NOTHING`,
        [primaryId, counterpartyId],
    );
    await dataSource.query(
        `INSERT INTO "territory_counterparty_product" ("counterpartyId", "channelId", "productId", "territoryId", "validFrom")
         VALUES ($1, 1, $2, $3, $4)`,
        [counterpartyId, productId, productTerritory, from],
    );
    const saved = await dataSource.getRepository(TerritoryRangeChange).save(
        new TerritoryRangeChange({
            territoryId: productTerritory,
            channelId: 1,
            effectiveFrom: from,
            pairs: 1,
            counterpartyIds: [counterpartyId],
            productIds: [productId],
        }),
    );
    return saved.uuid;
}

beforeAll(async () => {
    setEntityIdStrategy(new AutoIncrementIdStrategy(), ENTITIES);
    await createTestSchema(schema);
    await installExtension();
    dataSource = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        entities: ENTITIES,
        synchronize: true,
    });
    await dataSource.initialize();
    await dataSource.query(
        `CREATE TABLE "product" ("id" serial PRIMARY KEY, "customFieldsExternalid" varchar)`,
    );
    connection = createTestConnection(dataSource);
    service = new SalesPlanRangeAckService(connection, new TerritoryRangeChangeService(connection));
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

beforeEach(async () => {
    ctx = Object.create(testRequestContext) as typeof testRequestContext;
    await dataSource.query(
        'TRUNCATE "territory_range_change", "territory_counterparty_product", "territory_member", "territory", "sales_channel", "counterparty", "product", "sales_plan_version", "sales_plan" RESTART IDENTITY CASCADE',
    );
    await dataSource.query(
        `INSERT INTO "sales_channel" ("uuid", "name", "active") VALUES (gen_random_uuid(), 'b2b', true)`,
    );
    const customer = Number(
        (
            await dataSource.getRepository(Counterparty).save(
                new Counterparty({
                    erpId: 'c1',
                    legalName: 'c1',
                    shortName: 'c1',
                    isActive: true,
                } as never),
            )
        ).id,
    );
    const primary = await territory('primary');
    plan = await dataSource.getRepository(SalesPlan).save(
        new SalesPlan({
            number: '1',
            periodStart: '2026-12-01',
            periodEnd: '2026-12-31',
            departmentErpId: 'dept-1',
            ownerAdministratorId: '1',
            territoryId: primary,
        }),
    );
    version = await dataSource.getRepository(SalesPlanVersion).save(
        new SalesPlanVersion({
            planId: plan.id as number,
            versionNumber: 1,
            status: 'draft',
            basis: 'orders',
            createdByAdministratorId: '1',
            acknowledgedRangeChanges: [],
        }),
    );
    await new Promise(resolve => setTimeout(resolve, 20));
    changes = [
        await recordChange(primary, customer, '2026-11-01'),
        await recordChange(primary, customer, '2026-11-15'),
    ];
});

const locked = <T>(run: () => Promise<T>): Promise<T> =>
    withAggregateLock(connection, ctx, planLockKey(plan.id as number), run);
const stored = async (): Promise<string[]> =>
    (await dataSource.getRepository(SalesPlanVersion).findOneByOrFail({ id: version.id }))
        .acknowledgedRangeChanges;

describe('plan range acknowledgement', () => {
    it('leaves out a change that takes effect after the plan period', async () => {
        const primary = plan.territoryId as number;
        const customer = Number(
            (await dataSource.getRepository(Counterparty).findOneByOrFail({ erpId: 'c1' })).id,
        );
        await recordChange(primary, customer, '2027-01-01');
        expect((await service.pending(ctx, plan)).map(change => change.uuid).sort()).toEqual(
            [...changes].sort(),
        );
    });

    it('lists the changes recorded after the plan was made', async () => {
        expect((await service.pending(ctx, plan)).map(change => change.uuid).sort()).toEqual(
            [...changes].sort(),
        );
    });

    it('refuses a submit that leaves a change out, naming it, and stores nothing', async () => {
        await expect(service.acknowledge(ctx, plan, version, [changes[0]])).rejects.toMatchObject({
            extensions: { code: RANGE_CHANGES_NOT_ACKNOWLEDGED, changeUuids: [changes[1]] },
        });
        expect(await stored()).toEqual([]);
    });

    it('stores the acknowledgement on the revision and lists nothing after it', async () => {
        await service.acknowledge(ctx, plan, version, changes);
        expect([...(await stored())].sort()).toEqual([...changes].sort());
        expect(await service.pending(ctx, plan)).toEqual([]);
    });

    it('lists a change again when the revision that named it was withdrawn', async () => {
        await service.acknowledge(ctx, plan, version, changes);
        await dataSource
            .getRepository(SalesPlanVersion)
            .update({ id: version.id }, { status: 'cancelled' });
        expect(await service.pending(ctx, plan)).toHaveLength(2);
    });

    it('lists nothing for a product territory plan', async () => {
        const productPlan = new SalesPlan({ ...plan, id: undefined, territoryId: null });
        expect(await service.pending(ctx, productPlan)).toEqual([]);
    });

    it('serialises two concurrent submits under the plan lock: both complete, none lost', async () => {
        const results = await Promise.allSettled([
            locked(() => service.acknowledge(ctx, plan, version, changes)),
            locked(() => service.acknowledge(ctx, plan, version, changes)),
        ]);
        expect(results.every(r => r.status === 'fulfilled')).toBe(true);
        expect([...(await stored())].sort()).toEqual([...changes].sort());
    });

    it('a submit that races a new change is refused until that change is named too', async () => {
        const first = locked(() => service.acknowledge(ctx, plan, version, changes));
        await first;
        const primary = plan.territoryId as number;
        const [row] = await dataSource.query(
            `SELECT "counterpartyId" FROM "territory_member" LIMIT 1`,
        );
        const late = await recordChange(primary, row.counterpartyId, '2026-12-02');
        await expect(
            locked(() => service.acknowledge(ctx, plan, version, changes)),
        ).rejects.toMatchObject({ extensions: { changeUuids: [late] } });
        await locked(() => service.acknowledge(ctx, plan, version, [...changes, late]));
        expect(await stored()).toContain(late);
    });
});
