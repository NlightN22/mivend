import { DeepPartial } from '@vendure/common/lib/shared-types';
import { SearchKeyColumn, UuidEntity } from 'shared';
import { Check, Column, Entity, Index, JoinColumn, ManyToOne, OneToMany } from 'typeorm';

import { Counterparty } from './counterparty.entity';
import { ContactPerson } from './contact-person.entity';

export const SITE_ADDRESS_SOURCES = ['erp', 'geocoded', 'manual', 'legal'] as const;

// The site is the evolution of the trading point: ERP mirror columns stay, the portal adds identity and address quality.
@Entity()
@Check(
    'CHK_trading_point_address_source',
    `"addressSource" IN ('erp', 'geocoded', 'manual', 'legal')`,
)
@Index('IDX_trading_point_number', ['number'], { unique: true, where: '"number" IS NOT NULL' })
export class TradingPoint extends UuidEntity {
    constructor(input?: DeepPartial<TradingPoint>) {
        super(input);
    }

    @Index({ unique: true })
    @Column({ type: 'varchar' })
    erpId!: string;

    @ManyToOne(() => Counterparty, { nullable: false, onDelete: 'CASCADE' })
    @JoinColumn()
    counterparty!: Counterparty;

    @Column({ type: 'varchar' })
    counterpartyId!: string;

    @Column({ type: 'varchar' })
    name!: string;

    @SearchKeyColumn()
    searchKey!: string | null;

    @Column({ type: 'varchar' })
    address!: string;

    @Column({ type: 'float', nullable: true })
    latitude!: number | null;

    @Column({ type: 'float', nullable: true })
    longitude!: number | null;

    @Column({ type: 'varchar', nullable: true })
    workingHours!: string | null;

    @Column({ type: 'varchar', nullable: true })
    deliveryComment!: string | null;

    @Column({ type: 'boolean', default: true })
    isActive!: boolean;

    // Per-point change counter sent to the ERP; moved only by TradingPointVersionService.
    @Column({ type: 'int', default: 0 })
    version!: number;

    // 'active' | 'hidden' — customer-controlled soft delete
    @Column({ type: 'varchar', default: 'active' })
    customerStatus!: string;

    // true = added/edited by customer (not yet in ERP)
    @Column({ type: 'boolean', default: false })
    customerOwned!: boolean;

    // Servicing branch is separate from Counterparty.branchId, which is the commission/key-account axis.
    // Null falls back to Counterparty.branchId, then the default branch; override per point for chains.
    @Column({ type: 'varchar', nullable: true })
    servicingBranchId!: string | null;

    // Numeric reference for people, assigned by TradingPointNumberSubscriber from mivend_number_seq_site.
    @Column({ type: 'varchar', nullable: true })
    number!: string | null;

    // Where the address came from: erp, geocoded, manual or legal (an unconfirmed legal address).
    @Column({ type: 'varchar', default: 'erp' })
    addressSource!: string;

    @Column({ type: 'boolean', default: false })
    locationConfirmed!: boolean;

    @Column({ type: 'timestamp', nullable: true })
    lastCheckedAt!: Date | null;

    @OneToMany(() => ContactPerson, (cp: ContactPerson) => cp.tradingPoint, {
        cascade: true,
        eager: true,
    })
    contacts!: ContactPerson[];
}
