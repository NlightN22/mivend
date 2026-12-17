import {
    Column,
    Entity,
    EntitySchema,
    JoinColumn,
    ManyToOne,
    OneToMany,
    PrimaryGeneratedColumn,
} from 'typeorm';
import type { DeepPartial } from 'typeorm';
import { Counterparty } from '@mivend/plugin-counterparty';

@Entity('customer')
export class TestCustomer {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'varchar', nullable: true }) phoneNumber!: string | null;
    @Column({ type: 'varchar', default: '' }) firstName!: string;
    @Column({ type: 'varchar', default: '' }) lastName!: string;
    @Column({ name: 'customFieldsCounterpartyid', type: 'varchar', nullable: true })
    counterpartyId!: string | null;
}

export class TestOrderCustomFields {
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
}

@Entity('order')
export class TestOrder {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'varchar' }) code!: string;
    @Column({ type: 'varchar', default: 'PaymentSettled' }) state!: string;
    @Column({ type: 'varchar', default: 'USD' }) currencyCode!: string;
    @Column({ type: 'timestamp', default: () => 'now()' }) createdAt!: Date;
    @Column({ type: 'timestamp', nullable: true }) orderPlacedAt!: Date | null;
    @Column({ type: 'int', default: 0 }) subTotalWithTax!: number;
    @Column({ type: 'int', default: 0 }) shippingWithTax!: number;
    @Column(() => TestOrderCustomFields, { prefix: false }) customFields!: TestOrderCustomFields;
    @Column({ type: 'int', nullable: true }) customerId!: number | null;
    @ManyToOne(() => TestCustomer, { createForeignKeyConstraints: false })
    @JoinColumn({ name: 'customerId' })
    customer!: TestCustomer | null;
    @OneToMany(() => TestLine, l => l.order) lines!: TestLine[];
    @OneToMany(() => TestFulfillment, f => f.order) fulfillments!: TestFulfillment[];
}

@Entity('order_line')
export class TestLine {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'int' }) orderId!: number;
    @ManyToOne(() => TestOrder, { createForeignKeyConstraints: false })
    @JoinColumn({ name: 'orderId' })
    order!: TestOrder;
}

@Entity('fulfillment')
export class TestFulfillment {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'int' }) orderId!: number;
    @ManyToOne(() => TestOrder, { createForeignKeyConstraints: false })
    @JoinColumn({ name: 'orderId' })
    order!: TestOrder;
}

export const counterpartySchema = new EntitySchema({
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

export interface FlatOrder {
    code: string;
    createdAt?: Date;
    orderPlacedAt?: Date;
    subTotalWithTax?: number;
    customerId?: number;
    counterpartyId?: string;
    placedBy?: string;
    reservationState?: string;
    failureReason?: string;
    erpStatus?: string;
    hasCheckFindings?: boolean;
    tradingPointId?: string;
}

export function nestOrder(flat: FlatOrder): DeepPartial<TestOrder> {
    const { placedBy, failureReason, counterpartyId, reservationState, erpStatus, ...rest } = flat;
    const { hasCheckFindings, tradingPointId, ...own } = rest;
    return {
        ...own,
        customFields: {
            counterpartyId,
            placedByAdministratorId: placedBy,
            reservationFailureReason: failureReason,
            reservationState,
            erpStatus,
            hasCheckFindings,
            tradingPointId,
        },
    };
}
