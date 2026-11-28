import { DeepPartial } from '@vendure/common/lib/shared-types';
import { UuidEntity } from 'shared';
import { Column, Entity, Index } from 'typeorm';

// The logical plan of one org unit for one period; its revisions are SalesPlanVersion rows.
@Entity()
@Index('IDX_sales_plan_number', ['number'], { unique: true })
@Index('IDX_sales_plan_department_period', ['departmentErpId', 'periodStart', 'periodEnd'], {
    unique: true,
})
@Index('IDX_sales_plan_parent', ['parentPlanId'])
export class SalesPlan extends UuidEntity {
    constructor(input?: DeepPartial<SalesPlan>) {
        super(input);
    }

    @Column({ type: 'varchar' })
    number!: string;

    @Column({ type: 'date' })
    periodStart!: string;

    @Column({ type: 'date' })
    periodEnd!: string;

    @Column({ type: 'varchar' })
    departmentErpId!: string;

    @Column({ type: 'varchar' })
    ownerAdministratorId!: string;

    @Column({ type: 'int', nullable: true })
    parentPlanId!: number | null;

    // The one approved, effective revision; null until the first approval.
    @Column({ type: 'int', nullable: true })
    effectiveVersionId!: number | null;
}
