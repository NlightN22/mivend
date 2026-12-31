import { PLANNING_MODEL_ENTITIES } from '../../entities/planning-model-entities';
import { afterAll, beforeAll, beforeEach } from 'vitest';
import { DataSource } from 'typeorm';
import { AutoIncrementIdStrategy } from '@vendure/core';
import { setEntityIdStrategy } from '@vendure/core/dist/entity/set-entity-id-strategy';
import { Partner, PartnerCounterparty } from '@mivend/plugin-partners';
import { Counterparty, CounterpartyGroupErp } from '@mivend/plugin-counterparty';
import {
    SalesChannel,
    Territory,
    TerritoryCounterpartyProduct,
    TerritoryMember,
    PartnerTerritoryMember,
    TerritoryRangeChange,
    TerritoryRangeChangeService,
    TerritoryTransferRequest,
} from '@mivend/plugin-territories';
import {
    createTestConnection,
    createTestSchema,
    installPartnerMemberMirror,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testRequestContext,
    testSchemaOptions,
} from 'shared';

import { SalesPlanCancellation } from '../../entities/sales-plan-cancellation.entity';
import { SalesPlanRangeDismissal } from '../../entities/sales-plan-range-dismissal.entity';
import { SalesPlan } from '../../entities/sales-plan.entity';
import { SalesPlanVersion } from '../../entities/sales-plan-version.entity';
import { SalesPlanAllocation } from '../../entities/sales-plan-allocation.entity';
import { SalesPlanCompanyAssignment } from '../../entities/sales-plan-company-assignment.entity';
import { SalesPlanLine } from '../../entities/sales-plan-line.entity';
import { SalesPlanPart } from '../../entities/sales-plan-part.entity';
import { SalesPlanRangeAckService } from '../../sales-plan-range-ack.service';

// Real Postgres: one draft plan of a primary territory with two range changes that took products from its member.
const ENTITIES = [
    SalesPlanCancellation,
    SalesPlanRangeDismissal,
    SalesChannel,
    Territory,
    TerritoryMember,
    PartnerTerritoryMember,
    Partner,
    PartnerCounterparty,
    TerritoryCounterpartyProduct,
    TerritoryRangeChange,
    Counterparty,
    CounterpartyGroupErp,
    SalesPlan,
    ...PLANNING_MODEL_ENTITIES,
    SalesPlanVersion,
    SalesPlanLine,
    SalesPlanAllocation,
    SalesPlanCompanyAssignment,
    SalesPlanPart,
    TerritoryTransferRequest,
];
// A new context per test: the service remembers what it read per request, and plan ids restart with the tables.
export let ctx: typeof testRequestContext;
export let dataSource: DataSource;
export let connection: ReturnType<typeof createTestConnection>;
export let service: SalesPlanRangeAckService;
export let plan: SalesPlan;
export let version: SalesPlanVersion;
export let changes: string[];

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
export async function recordChange(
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

export function useRangeChangeFixture(name: string): void {
    const { schema, extra } = testSchemaOptions(name);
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
        await installPartnerMemberMirror(dataSource);
        await dataSource.query(
            `CREATE TABLE "product" ("id" serial PRIMARY KEY, "customFieldsExternalid" varchar)`,
        );
        connection = createTestConnection(dataSource);
        service = new SalesPlanRangeAckService(
            connection,
            new TerritoryRangeChangeService(connection),
        );
    });

    afterAll(async () => {
        await dataSource.destroy();
        await dropTestSchema(schema);
    });

    beforeEach(async () => {
        ctx = Object.create(testRequestContext) as typeof testRequestContext;
        await dataSource.query(
            'TRUNCATE "territory_transfer_request", "sales_plan_part", "territory_range_change", "territory_counterparty_product", "territory_member", "partner_territory_member", "partner_counterparty", "partner", "territory", "sales_channel", "counterparty", "product", "sales_plan_version", "sales_plan_range_dismissal", "sales_plan_line", "sales_plan" RESTART IDENTITY CASCADE',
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
}
