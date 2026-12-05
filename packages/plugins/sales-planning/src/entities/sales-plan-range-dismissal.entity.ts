import { DeepPartial } from '@vendure/common/lib/shared-types';
import { UuidEntity } from 'shared';
import { Column, Entity, Index } from 'typeorm';

// The answer "this range change does not affect the plan": it ends the review of that change for that plan.
@Entity()
@Index('IDX_sales_plan_range_dismissal_change', ['planId', 'changeUuid'], { unique: true })
export class SalesPlanRangeDismissal extends UuidEntity {
    constructor(input?: DeepPartial<SalesPlanRangeDismissal>) {
        super(input);
    }

    @Column({ type: 'int' })
    planId!: number;

    @Column({ type: 'uuid' })
    changeUuid!: string;

    @Column({ type: 'text' })
    comment!: string;

    @Column({ type: 'varchar' })
    dismissedByAdministratorId!: string;
}
