import { ErpMirrorEntity } from 'shared';
import { Column, Entity, Index } from 'typeorm';

// The last state the ERP stream sent for a contract; only the stream writes it, Contract is mivend's record.
@Entity()
export class ContractErp extends ErpMirrorEntity {
    @Index({ unique: true })
    @Column({ type: 'varchar' })
    erpId!: string;

    @Column({ type: 'varchar', nullable: true })
    name!: string | null;

    @Column({ type: 'varchar', nullable: true })
    organizationId!: string | null;

    @Column({ type: 'varchar', nullable: true })
    priceTypeId!: string | null;

    @Column({ type: 'varchar', nullable: true })
    currency!: string | null;

    @Column({ type: 'varchar', nullable: true })
    contractKind!: string | null;

    @Column({ type: 'varchar', nullable: true })
    paymentKind!: string | null;

    @Column({ type: 'int', nullable: true })
    paymentDelayDays!: number | null;

    @Column({ type: 'varchar', nullable: true })
    brandManufacturerId!: string | null;

    @Column({ type: 'boolean', nullable: true })
    isActive!: boolean | null;
}
