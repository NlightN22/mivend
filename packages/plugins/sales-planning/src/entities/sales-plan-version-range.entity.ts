import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

// The product ranges of a territory plan's members as a version froze them, in ERP ids; validTo is exclusive.
@Entity()
@Index('IDX_sales_plan_version_range_version', ['versionId', 'customerErpId'])
export class SalesPlanVersionRange {
    @PrimaryGeneratedColumn({ primaryKeyConstraintName: 'PK_sales_plan_version_range' })
    id!: number;

    @Column({ type: 'int' })
    versionId!: number;

    @Column({ type: 'varchar' })
    customerErpId!: string;

    @Column({ type: 'varchar' })
    productErpId!: string;

    @Column({ type: 'int' })
    productTerritoryId!: number;

    @Column({ type: 'date' })
    validFrom!: string;

    @Column({ type: 'date', nullable: true })
    validTo!: string | null;
}
