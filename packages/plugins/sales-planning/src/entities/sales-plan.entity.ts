import { DeepPartial } from '@vendure/common/lib/shared-types';
import { UuidEntity } from 'shared';
import { Column, Entity, Index, JoinColumn, ManyToOne } from 'typeorm';

import { PlanningModel } from './planning-model.entity';

// The logical plan of one org unit, one territory or (financial or distribution model) the companies, or the territories and brands, for one period; its revisions are SalesPlanVersion rows.
@Entity()
@Index('IDX_sales_plan_number', ['number'], { unique: true })
@Index('IDX_sales_plan_department_period', ['departmentErpId', 'periodStart', 'periodEnd'], {
    unique: true,
    where: '"territoryId" IS NULL',
})
@Index('IDX_sales_plan_company_period', ['modelId', 'periodStart', 'periodEnd'], {
    unique: true,
    where: '"departmentErpId" IS NULL AND "closed" = false',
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

    // Null for a company (financial) or distribution plan: no department owns it; the model kind tells them apart.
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

    // True when no version is live (see plan-closed-state.ts); a closed company plan does not block its month.
    @Column({ type: 'boolean', default: false })
    closed!: boolean;
}
