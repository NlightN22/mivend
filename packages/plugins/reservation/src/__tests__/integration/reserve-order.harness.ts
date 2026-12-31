import { afterAll, beforeAll, beforeEach } from 'vitest';
import {
    Column,
    CreateDateColumn,
    DataSource,
    Entity,
    EntityManager,
    Index,
    JoinColumn,
    ManyToOne,
    OneToMany,
    PrimaryColumn,
    PrimaryGeneratedColumn,
} from 'typeorm';
import type { EventBus, RequestContext, TransactionalConnection } from '@vendure/core';
import {
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import { ReservationService } from '../../reservation.service';

// VendureEntity needs a bootstrap-time EntityIdStrategy, so tables are hand-rolled to match prod.
// entityMap maps real Vendure entities to these tables, so ReservationService runs unmodified.

// Flattened columns like Vendure's custom fields, so `update(id, { customFields: { key } })` merges
// instead of replacing the whole object.
export class TestOrderCustomFields {
    @Column({ type: 'varchar', nullable: true }) uuid!: string | null;
    @Column({ type: 'varchar', nullable: true }) branchId!: string | null;
    @Column({ type: 'boolean', nullable: true }) isExternal!: boolean | null;
    @Column({ type: 'varchar', nullable: true }) approvalState!: string | null;
    @Column({ type: 'boolean', default: false }) hasCheckFindings!: boolean;
    @Column({ type: 'varchar', nullable: true }) reservationState!: string | null;
    @Column({ type: 'varchar', nullable: true }) erpStatus!: string | null;
    @Column({ type: 'varchar', nullable: true }) erpOrderId!: string | null;
    @Column({ type: 'timestamp', nullable: true }) erpStatusAt!: Date | null;
    @Column({ type: 'timestamp', nullable: true }) erpReserveUntil!: Date | null;
    @Column({ type: 'varchar', nullable: true }) erpOrderStatus!: string | null;
    @Column({ type: 'varchar', nullable: true }) erpContractId!: string | null;
    @Column({ type: 'varchar', nullable: true }) latestFulfillmentState!: string | null;
    @Column({ type: 'varchar', nullable: true }) erpRegistrationDocumentNumber!: string | null;
    @Column({ type: 'varchar', nullable: true }) erpRegistrationStatus!: string | null;
    @Column({ type: 'varchar', nullable: true }) erpRejectionReasonCode!: string | null;
    @Column({ type: 'varchar', nullable: true }) erpRejectionReasonText!: string | null;
    @Column({ type: 'varchar', nullable: true }) reservationFailureReason!: string | null;
    @Column({ type: 'text', nullable: true }) reservationFailureDetail!: string | null;
    @Column({ type: 'timestamp', nullable: true }) reservationFailedAt!: Date | null;
    @Column({ type: 'timestamp', nullable: true }) cancelRequestedAt!: Date | null;
    @Column({ type: 'varchar', nullable: true }) cancelReason!: string | null;
    @Column({ type: 'varchar', nullable: true }) cancelRequestStatus!: string | null;
    @Column({ type: 'text', nullable: true }) cancelRefusalReason!: string | null;
    @Column({ type: 'varchar', nullable: true }) tradingPointId!: string | null;
    @Column({ type: 'varchar', nullable: true }) deliveryAddress!: string | null;
}

@Entity('reservation_test_customer')
export class TestCustomer {
    @PrimaryColumn({ type: 'varchar' }) id!: string;
}

@Entity('reservation_test_order')
export class TestOrder {
    @PrimaryGeneratedColumn('uuid') id!: string;
    @Column({ type: 'varchar', nullable: true }) customerId!: string | null;
    @ManyToOne(() => TestCustomer, { createForeignKeyConstraints: false })
    @JoinColumn({ name: 'customerId' })
    customer!: TestCustomer | null;
    @Column({ type: 'boolean', default: false }) active!: boolean;
    @Column({ type: 'timestamp', nullable: true }) orderPlacedAt!: Date | null;
    @Column(() => TestOrderCustomFields) customFields!: TestOrderCustomFields;
    @Column({ type: 'varchar', default: 'PaymentAuthorized' }) state!: string;
    @Column({ type: 'varchar', default: 'ORD-1' }) code!: string;
    @OneToMany(() => TestOrderLine, line => line.order) lines!: TestOrderLine[];
}

@Entity('reservation_test_payment')
export class TestPayment {
    @PrimaryGeneratedColumn('uuid') id!: string;
    @Column({ type: 'varchar' }) state!: string;
    @Column({ type: 'varchar' }) orderId!: string;
    @Column({ type: 'simple-json', nullable: true }) metadata!: Record<string, unknown> | null;
    @CreateDateColumn() createdAt!: Date;
    @ManyToOne(() => TestOrder)
    @JoinColumn({ name: 'orderId' })
    order!: TestOrder;
}

@Entity('reservation_test_product_variant')
export class TestProductVariant {
    @PrimaryGeneratedColumn('uuid') id!: string;
    // Gate checks (warehouse, counterparty, product externalId) are shimmed to always pass: this suite
    // only tests real-Postgres StockLevel locking; the gate is covered by unit tests.
    @Column({ type: 'varchar', default: 'product-x' }) productId!: string;
    @Column({ type: 'jsonb', default: {} }) customFields!: Record<string, unknown>;
}

@Entity('reservation_test_order_line')
export class TestOrderLine {
    @PrimaryGeneratedColumn('uuid') id!: string;
    @Column({ type: 'varchar' }) productVariantId!: string;
    @Column({ type: 'int' }) quantity!: number;
    @Column({ type: 'varchar' }) orderId!: string;
    @Column({ type: 'varchar', nullable: true }) productVariantEntityId!: string | null;
    @Column({ type: 'jsonb', default: { organizationId: 1 } }) customFields!: Record<
        string,
        unknown
    >;
    @ManyToOne(() => TestOrder, order => order.lines)
    @JoinColumn({ name: 'orderId' })
    order!: TestOrder;
    @ManyToOne(() => TestProductVariant)
    @JoinColumn({ name: 'productVariantEntityId' })
    productVariant!: TestProductVariant | null;
}

@Entity('reservation_test_stock_location')
export class TestStockLocation {
    @PrimaryGeneratedColumn('uuid') id!: string;
    @Column({ type: 'varchar', default: 'Default Stock Location' }) name!: string;
}

@Entity('reservation_test_stock_level')
export class TestStockLevel {
    @PrimaryGeneratedColumn('uuid') id!: string;
    @Column({ type: 'varchar' }) productVariantId!: string;
    @Column({ type: 'varchar' }) stockLocationId!: string;
    @Column({ type: 'int' }) stockOnHand!: number;
    @Column({ type: 'int', default: 0 }) stockAllocated!: number;
}

@Index('idx_reservation_test_active_line_location', ['orderLineId', 'stockLocationId'], {
    unique: true,
    where: `"status" = 'active'`,
})
@Entity('reservation_test_reservation')
export class TestReservation {
    @PrimaryGeneratedColumn('uuid') id!: string;
    @Column({ type: 'varchar' }) orderId!: string;
    @Column({ type: 'varchar' }) orderLineId!: string;
    @Column({ type: 'varchar' }) productVariantId!: string;
    @Column({ type: 'varchar' }) stockLocationId!: string;
    @Column({ type: 'int' }) quantity!: number;
    @Column({ type: 'varchar' }) status!: string;
    @Column({ type: 'timestamp' }) reservedAt!: Date;
    @Column({ type: 'timestamp' }) expiresAt!: Date;
    @Column({ type: 'timestamp', nullable: true }) releasedAt!: Date | null;
    @Column({ type: 'int', default: 1 }) reservationGeneration!: number;
    @Column({ type: 'varchar' }) creationMethod!: string;
    @Column({ type: 'varchar', nullable: true }) confirmedByAdministratorId!: string | null;
    @Column({ type: 'timestamp', nullable: true }) interventionFlaggedAt!: Date | null;
    @Column({ type: 'varchar' }) erpOperationId!: string;
    @Column({ type: 'varchar', nullable: true }) erpReleaseOperationId!: string | null;
    @Column({ type: 'timestamp', nullable: true }) erpConfirmedAt!: Date | null;
    @Column({ type: 'timestamp', nullable: true }) erpHandedOverAt!: Date | null;
}

@Entity('order_erp_trace_entry')
@Index(['orderId', 'id'])
export class TestErpTraceEntry {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'uuid' }) uuid!: string;
    @Column({ type: 'varchar' }) orderId!: string;
    @Column({ type: 'varchar' }) kind!: string;
    @Column({ type: 'jsonb', nullable: true }) facts!: object | null;
    @Column({ type: 'timestamp' }) occurredAt!: Date;
    @Column({ type: 'timestamp', nullable: true }) dismissedAt!: Date | null;
    @Column({ type: 'int', nullable: true }) dismissedByAdministratorId!: number | null;
}

const entityMap = {
    Order: TestOrder,
    OrderLine: TestOrderLine,
    Reservation: TestReservation,
    StockLevel: TestStockLevel,
    StockLocation: TestStockLocation,
    Payment: TestPayment,
    OrderErpTraceEntry: TestErpTraceEntry,
} as const;

export const mockCtx = { activeUserId: 'user-1' } as unknown as RequestContext;

function withManager(ctx: RequestContext, manager: EntityManager): RequestContext {
    return { ...ctx, __manager: manager } as unknown as RequestContext;
}

export interface ReserveOrderHarness {
    dataSource: DataSource;
    connection: TransactionalConnection;
    service: ReservationService;
    location: TestStockLocation;
    productVariant: TestProductVariant;
    published: unknown[];
}

// Registers the suite hooks; the returned object is filled in by beforeAll. ReservationService
// runs unmodified against real Postgres, only the ERP-export gate collaborators are shimmed.
export interface HarnessExtras {
    entities: Array<new () => object>;
    entityMap: Record<string, new () => object>;
    repricer?: (h: ReserveOrderHarness) => { reprice: (...args: never[]) => Promise<void> };
}

export function useReserveOrderHarness(
    schemaKey: string,
    extras: HarnessExtras = { entities: [], entityMap: {} },
): ReserveOrderHarness {
    const { schema, extra } = testSchemaOptions(schemaKey);
    const h = { published: [] as unknown[] } as ReserveOrderHarness;

    beforeAll(async () => {
        await createTestSchema(schema);
        h.dataSource = new DataSource({
            type: 'postgres',
            ...testDataSourceConnectionOptions(),
            schema,
            extra,
            entities: [
                TestCustomer,
                TestOrder,
                TestOrderLine,
                TestProductVariant,
                TestStockLocation,
                TestStockLevel,
                TestReservation,
                TestPayment,
                TestErpTraceEntry,
                ...extras.entities,
            ],
            synchronize: true,
        });
        await h.dataSource.initialize();
        await h.dataSource.query(
            `CREATE TABLE stock_movement (id serial PRIMARY KEY, "productVariantId" varchar,
                "stockLocationId" varchar, "orderLineId" varchar, type varchar, quantity int)`,
        );

        // The mivend#85 export gate reads Product.customFields.externalId: every product gets a fake one.
        const rawQuery = (
            manager: EntityManager | undefined,
            sql: string,
            params?: unknown[],
        ): Promise<unknown> =>
            sql.includes('FROM product p')
                ? Promise.resolve([{ id: 'product-x', externalId: 'ext-product-x' }])
                : sql.includes('"customFieldsUuid"')
                  ? h.dataSource.query(
                        `SELECT id FROM reservation_test_order WHERE "customFieldsUuid" = $1`,
                        params,
                    )
                  : sql.includes('"customFieldsErporderid"')
                    ? h.dataSource.query(
                          `SELECT id FROM reservation_test_order WHERE "customFieldsErporderid" = $1 LIMIT 1`,
                          params,
                      )
                    : (manager ?? h.dataSource.manager).query(sql, params);
        h.connection = {
            getRepository: (ctx: RequestContext, entity: { name: string } | string) => {
                const manager = (ctx as unknown as { __manager?: EntityManager }).__manager;
                if (typeof entity === 'string') {
                    return {
                        query: (sql: string, params?: unknown[]) => rawQuery(manager, sql, params),
                    };
                }
                const target =
                    entityMap[entity.name as keyof typeof entityMap] ??
                    extras.entityMap[entity.name];
                return manager ? manager.getRepository(target) : h.dataSource.getRepository(target);
            },
            withTransaction: async (
                ctx: RequestContext,
                work: (txCtx: RequestContext) => Promise<unknown>,
            ) => {
                // Like Vendure: a nested withTransaction joins the ctx's open transaction.
                const open = (ctx as unknown as { __manager?: EntityManager }).__manager;
                if (open) return work(ctx);
                return h.dataSource.transaction(manager => work(withManager(ctx, manager)));
            },
        } as unknown as TransactionalConnection;

        const eventBus = {
            publish: (event: unknown) => {
                h.published.push(event);
            },
        } as unknown as EventBus;
        h.service = new ReservationService(
            h.connection,
            eventBus,
            { findBranchStockLocationIds: async () => [String(h.location.id)] } as never,
            { getForCustomer: async () => ({ erpId: 'counterparty-x' }) } as never,
            { resolveOrderContract: async () => ({ erpId: 'contract-x' }) } as never,
            { requiredMultiple: async () => 1 } as never,
            { isHeld: async () => false } as never,
            {
                clampDays: async (_ctx: unknown, _order: unknown, days: number) => days,
            } as never,
            {
                reprice: (...args: never[]) =>
                    (extras.repricer?.(h).reprice(...args) ?? Promise.resolve()) as Promise<void>,
            } as never,
        );
        h.location = await h.dataSource.getRepository(TestStockLocation).save({});
        h.productVariant = await h.dataSource
            .getRepository(TestProductVariant)
            .save({ customFields: { organizationId: 1 } });
    });

    afterAll(async () => {
        await h.dataSource.destroy();
        await dropTestSchema(schema);
    });

    beforeEach(async () => {
        h.published.length = 0;
        await h.dataSource.query(
            'TRUNCATE TABLE reservation_test_reservation, reservation_test_order_line, ' +
                'reservation_test_payment, reservation_test_order, reservation_test_stock_level CASCADE',
        );
    });

    return h;
}
