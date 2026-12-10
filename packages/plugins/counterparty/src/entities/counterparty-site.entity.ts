import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

// Extra counterparties served by a site; TradingPoint.counterpartyId stays the primary owner.
@Entity()
@Index('IDX_counterparty_site_pair', ['counterpartyId', 'siteId'], { unique: true })
@Index('IDX_counterparty_site_site', ['siteId'])
export class CounterpartySite {
    @PrimaryGeneratedColumn()
    id!: number;

    @Column({ type: 'int' })
    counterpartyId!: number;

    @Column({ type: 'int' })
    siteId!: number;

    @Column({ type: 'varchar', nullable: true })
    createdByAdministratorId!: string | null;
}
