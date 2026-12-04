import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

// The product rules behind the frozen ranges of a version, copied so the origin of a range stays readable.
@Entity()
@Index('IDX_sales_plan_version_rule_version', ['versionId'])
export class SalesPlanVersionRule {
    @PrimaryGeneratedColumn({ primaryKeyConstraintName: 'PK_sales_plan_version_rule' })
    id!: number;

    @Column({ type: 'int' })
    versionId!: number;

    @Column({ type: 'uuid' })
    ruleUuid!: string;

    @Column({ type: 'int' })
    productTerritoryId!: number;

    @Column({ type: 'boolean' })
    exclude!: boolean;

    @Column({ type: 'date' })
    validFrom!: string;

    @Column({ type: 'date', nullable: true })
    validTo!: string | null;

    @Column({ type: 'jsonb' })
    filter!: Record<string, unknown>;
}
