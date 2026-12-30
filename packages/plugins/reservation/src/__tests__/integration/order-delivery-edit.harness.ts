import { Column, Entity, JoinColumn, ManyToOne, OneToMany, PrimaryGeneratedColumn } from 'typeorm';

import { TestOrder } from './reserve-order.harness';
import type { HarnessExtras } from './reserve-order.harness';

@Entity('reservation_test_shipping_method')
export class TestShippingMethod {
    @PrimaryGeneratedColumn('uuid') id!: string;
    @Column({ type: 'varchar' }) code!: string;
    @Column({ type: 'timestamp', nullable: true }) deletedAt!: Date | null;
    @Column({ type: 'jsonb', default: { code: 'zero-rate', args: [] } }) calculator!: unknown;
}

@Entity('reservation_test_shipping_line')
export class TestShippingLine {
    @PrimaryGeneratedColumn('uuid') id!: string;
    @Column({ type: 'varchar' }) orderId!: string;
    @Column({ type: 'varchar' }) shippingMethodId!: string;
    @ManyToOne(() => TestOrder)
    @JoinColumn({ name: 'orderId' })
    order!: TestOrder;
}

@Entity('reservation_test_term_request')
export class TestTermRequest {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'varchar' }) orderId!: string;
    @Column({ type: 'varchar' }) status!: string;
}

// The tables the real PartnerSiteService reads, with the column types of the migrated schema.
@Entity('counterparty')
export class TestCounterpartyRow {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'varchar' }) shortName!: string;
    @Column({ type: 'varchar', nullable: true }) fullName!: string | null;
    @Column({ type: 'boolean', default: true }) isActive!: boolean;
}

@Entity('partner_counterparty')
export class TestPartnerLink {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'int' }) partnerId!: number;
    @Column({ type: 'int' }) counterpartyId!: number;
    @Column({ type: 'date', nullable: true }) validTo!: string | null;
}

@Entity('partner_site')
export class TestPartnerSiteLink {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'int' }) partnerId!: number;
    @Column({ type: 'int' }) siteId!: number;
    @Column({ type: 'date', nullable: true }) validTo!: string | null;
}

@Entity('trading_point')
export class TestTradingPointRow {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'int' }) counterpartyId!: number;
    @Column({ type: 'varchar' }) name!: string;
    @Column({ type: 'varchar', default: 'Address 1' }) address!: string;
    @Column({ type: 'boolean', default: true }) isActive!: boolean;
    @Column({ type: 'varchar', default: 'active' }) customerStatus!: string;
    @OneToMany(() => TestContactRow, c => c.tradingPoint)
    contacts!: TestContactRow[];
}

@Entity('contact_person')
export class TestContactRow {
    @PrimaryGeneratedColumn() id!: number;
    @ManyToOne(() => TestTradingPointRow, tp => tp.contacts)
    @JoinColumn()
    tradingPoint!: TestTradingPointRow;
}

export const deliveryExtras: HarnessExtras = {
    entities: [
        TestShippingMethod,
        TestShippingLine,
        TestTermRequest,
        TestCounterpartyRow,
        TestPartnerLink,
        TestPartnerSiteLink,
        TestTradingPointRow,
        TestContactRow,
    ],
    entityMap: {
        TradingPoint: TestTradingPointRow,
        ShippingMethod: TestShippingMethod,
        ShippingLine: TestShippingLine,
        ReservationTermRequest: TestTermRequest,
    },
};
