import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

@Entity('contract')
export class TestContract {
    @PrimaryGeneratedColumn('increment') id!: number;
    @Column({ type: 'uuid', default: () => 'gen_random_uuid()' }) uuid!: string;
    @Column({ type: 'varchar', nullable: true }) erpId!: string | null;
    @Column({ type: 'varchar' }) number!: string;
    @Column({ type: 'int', default: 0 }) version!: number;
    @Column({ type: 'varchar' }) counterpartyId!: string;
    @Column({ type: 'varchar' }) organizationId!: string;
    @Column({ type: 'varchar' }) priceTypeId!: string;
    @Column({ type: 'varchar', nullable: true }) currency!: string | null;
    @Column({ type: 'boolean', default: true }) isActive!: boolean;
    @Column({ type: 'varchar', nullable: true }) name!: string | null;
    @Column({ type: 'varchar' }) contractKind!: string;
    @Column({ type: 'varchar', nullable: true }) paymentKind!: string | null;
    @Column({ type: 'varchar' }) contractType!: string;
    @Column({ type: 'varchar', nullable: true }) settlementMode!: string | null;
    @Column({ type: 'date', nullable: true }) contractDate!: string | null;
}
