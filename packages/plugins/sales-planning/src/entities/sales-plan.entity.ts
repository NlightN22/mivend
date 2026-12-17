import { DeepPartial } from '@vendure/common/lib/shared-types';
import { UuidEntity } from 'shared';
import { Column, Entity, Index, JoinColumn, ManyToOne } from 'typeorm';

import { PlanningModel } from './planning-model.entity';

// The logical plan of one org unit, one territory or (financial model) the companies for one period; its revisions are SalesPlanVersion rows.
@Entity()
@Index('IDX_sales_plan_number', ['number'], { unique: true })
@Index('IDX_sales_plan_department_period', ['departmentErpId', 'periodStart', 'periodEnd'], {
    unique: true,
    where: '"territoryId" IS NULL',
})
@Index('IDX_sales_plan_company_period', ['modelId', 'periodStart', 'periodEnd'], {
    unique: true,
    where: '"departmentErpId" IS NULL',
})
@Index('IDX_sales_plan_territory_period', ['territoryId', 'periodStart', 'periodEnd'], {
    where: '"territoryId" IS NOT NULL',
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

    // Null for a company (financial) plan: its lines name the companies, no department owns it.
    @Column({ type: 'varchar', nullable: true })
    departmentErpId!: string | null;

    @Column({ type: 'varchar' })
    ownerAdministratorId!: string;

    // Set for a plan of one territory (its id in the territories plugin); the department comes from it.
    @Column({ type: 'int', nullable: true })
    territoryId!: number | null;

    // The planning model of the plan; every plan made before models existed is on the system territory model.
    @Column({ type: 'int', nullable: true })
    modelId!: number | null;

    @ManyToOne(() => PlanningModel, { nullable: true })
    @JoinColumn({ name: 'modelId' })
    model?: PlanningModel | null;

    @Column({ type: 'int', nullable: true })
    parentPlanId!: number | null;

    // The one approved, effective revision; null until the first approval.
    @Column({ type: 'int', nullable: true })
    effectiveVersionId!: number | null;
}
