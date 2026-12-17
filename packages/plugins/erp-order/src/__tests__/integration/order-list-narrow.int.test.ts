import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
    Column,
    DataSource,
    Entity,
    EntitySchema,
    JoinColumn,
    ManyToOne,
    OneToMany,
    PrimaryGeneratedColumn,
} from 'typeorm';
import type { ListQueryBuilder, RequestContext } from '@vendure/core';
import { AccessScopeService } from '@mivend/plugin-access-control';
import type { AccessScope } from '@mivend/plugin-access-control';
import { Counterparty } from '@mivend/plugin-counterparty';
import {
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import { OrderListService } from '../../order-list.service';
import { OrderVisibilityService } from '../../order-visibility.service';

@Entity('customer')
class TestCustomer {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'varchar', default: '' }) firstName!: string;
    @Column({ type: 'varchar', default: '' }) lastName!: string;
    @Column({ type: 'varchar', nullable: true }) phoneNumber!: string | null;
    @Column({ name: 'customFieldsCounterpartyid', type: 'varchar', nullable: true })
    counterpartyId!: string | null;
}

class TestCustomFields {
    @Column({ name: 'customFieldsCounterpartyid', type: 'varchar', nullable: true })
    counterpartyId!: string | null;
    @Column({ name: 'customFieldsPlacedbyadministratorid', type: 'varchar', nullable: true })
    placedByAdministratorId!: string | null;
    @Column({ name: 'customFieldsReservationstate', type: 'varchar', nullable: true })
    reservationState!: string | null;
    @Column({ name: 'customFieldsReservationfailurereason', type: 'varchar', nullable: true })
    reservationFailureReason!: string | null;
    @Column({ name: 'customFieldsErpstatus', type: 'varchar', nullable: true })
    erpStatus!: string | null;
    @Column({ name: 'customFieldsHascheckfindings', type: 'boolean', default: false })
    hasCheckFindings!: boolean;
    @Column({ name: 'customFieldsTradingpointid', type: 'varchar', nullable: true })
    tradingPointId!: string | null;
    @Column({ name: 'customFieldsErppaidamount', type: 'int', nullable: true })
    wide!: number | null;
}

@Entity('order')
class TestOrder {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'varchar' }) code!: string;
    @Column({ type: 'varchar', default: 'PaymentSettled' }) state!: string;
    @Column({ type: 'varchar', default: 'USD' }) currencyCode!: string;
    @Column({ type: 'timestamp', default: () => 'now()' }) createdAt!: Date;
    @Column({ type: 'timestamp', nullable: true }) orderPlacedAt!: Date | null;
    @Column({ type: 'int', default: 0 }) subTotalWithTax!: number;
    @Column({ type: 'int', default: 0 }) shippingWithTax!: number;
    @Column(() => TestCustomFields, { prefix: false }) customFields!: TestCustomFields;
    @Column({ type: 'int', nullable: true }) customerId!: number | null;
    @ManyToOne(() => TestCustomer, { createForeignKeyConstraints: false })
    @JoinColumn({ name: 'customerId' })
    customer!: TestCustomer | null;
    @OneToMany(() => TestLine, l => l.order) lines!: TestLine[];
    @OneToMany(() => TestFulfillment, f => f.order) fulfillments!: TestFulfillment[];
}

@Entity('order_line')
class TestLine {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'int' }) orderId!: number;
    @ManyToOne(() => TestOrder, { createForeignKeyConstraints: false })
    @JoinColumn({ name: 'orderId' })
    order!: TestOrder;
}

@Entity('fulfillment')
class TestFulfillment {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'int' }) orderId!: number;
    @ManyToOne(() => TestOrder, { createForeignKeyConstraints: false })
    @JoinColumn({ name: 'orderId' })
    order!: TestOrder;
}

const counterpartySchema = new EntitySchema({
    name: 'counterparty',
    target: Counterparty,
    columns: {
        id: { type: Number, primary: true, generated: true },
        erpId: { type: String },
        legalName: { type: String, default: '' },
        shortName: { type: String, default: '' },
        inn: { type: String, nullable: true },
        assignedManagerId: { type: String, nullable: true },
        branchId: { type: String, nullable: true },
        erpGroupLabel: { type: String, default: '' },
    },
});

const { schema, extra } = testSchemaOptions('order_list_narrow');
let dataSource: DataSource;
let scope: AccessScope;
let service: OrderListService;
const ctx = {} as RequestContext;
const ORDERS = 3000;

beforeAll(async () => {
    await createTestSchema(schema);
    dataSource = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        entities: [TestOrder, TestCustomer, TestLine, TestFulfillment, counterpartySchema],
        synchronize: true,
    });
    await dataSource.initialize();
    await dataSource.query(
        `CREATE TABLE counterparty_team_member ("counterpartyId" varchar, "administratorId" varchar)`,
    );
    await dataSource.query(
        `CREATE TABLE trading_point (id serial primary key, "servicingBranchId" varchar)`,
    );
    const realScope = new AccessScopeService({} as never, {} as never, {} as never);
    const visibility = new OrderVisibilityService(
        {} as unknown as ListQueryBuilder,
        {
            resolveOrderScope: async () => scope,
            applyOwnCounterpartyFilter: realScope.applyOwnCounterpartyFilter.bind(realScope),
            managerClause: realScope.managerClause.bind(realScope),
        } as unknown as AccessScopeService,
    );
    service = new OrderListService(
        { getRepository: () => dataSource.getRepository(TestOrder) } as never,
        visibility,
    );
    await dataSource.query(`INSERT INTO counterparty ("erpId", "assignedManagerId", "shortName")
        SELECT 'cp-' || i, (i % 5)::text, 'Company ' || i FROM generate_series(1, 50) i`);
    await dataSource.query(
        `INSERT INTO customer ("firstName", "lastName") VALUES ('First', 'Last')`,
    );
    await dataSource.query(`INSERT INTO "order" (code, "customerId", "subTotalWithTax", "shippingWithTax",
            "customFieldsCounterpartyid", "customFieldsErpstatus", "customFieldsErppaidamount")
        SELECT 'O' || i, 1, i, 10, (i % 50 + 1)::text, 'NEW', 12345
        FROM generate_series(1, ${ORDERS}) i`);
    await dataSource.query(
        `INSERT INTO order_line ("orderId") SELECT id FROM "order"; INSERT INTO fulfillment ("orderId") SELECT id FROM "order";`,
    );
    await dataSource.query('ANALYZE "order"');
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

describe('the manager order list page (real Postgres)', () => {
    it('reads only the listed columns and skips lines and fulfillments unless asked', async () => {
        scope = { kind: 'all' } as AccessScope;
        const page = await service.findVisible(ctx, { take: 5 });
        expect(page.totalItems).toBe(ORDERS);
        expect(page.items).toHaveLength(5);
        const first = page.items[0] as unknown as TestOrder;
        expect(first.code).toBeTruthy();
        expect(first.customFields.erpStatus).toBe('NEW');
        expect(first.customer).toMatchObject({ firstName: 'First', lastName: 'Last' });
        expect(first.customFields.wide).toBeUndefined();
        expect(first.lines).toBeUndefined();
    });

    it('loads lines and fulfillments when the request selects them', async () => {
        scope = { kind: 'all' } as AccessScope;
        const page = await service.findVisible(
            ctx,
            { take: 3 },
            undefined,
            undefined,
            undefined,
            true,
        );
        const first = page.items[0] as unknown as TestOrder;
        expect(first.lines).toHaveLength(1);
        expect(first.fulfillments).toHaveLength(1);
    });

    it('keeps the scope: an own-clients manager sees only that manager counterparties', async () => {
        scope = { kind: 'own', administratorId: '3' } as AccessScope;
        const page = await service.findVisible(ctx, { take: 100 });
        expect(page.totalItems).toBe(ORDERS / 5);
        expect(page.items.length).toBe(100);
    });
});
