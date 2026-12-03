import { DeepPartial } from '@vendure/common/lib/shared-types';
import { UuidEntity } from 'shared';
import { Column, Entity, Index } from 'typeorm';

import type { PlanBasis, PlanSnapshot, PlanVersionStatus } from '../types';

@Entity()
@Index('IDX_sales_plan_version_revision', ['planId', 'versionNumber'], { unique: true })
@Index('IDX_sales_plan_version_one_approved', ['planId'], {
    unique: true,
    where: `"status" = 'approved'`,
})
@Index('IDX_sales_plan_version_one_open', ['planId'], {
    unique: true,
    where: `"status" IN ('draft', 'submitted')`,
})
export class SalesPlanVersion extends UuidEntity {
    constructor(input?: DeepPartial<SalesPlanVersion>) {
        super(input);
    }

    @Column({ type: 'int' })
    planId!: number;

    @Column({ type: 'int' })
    versionNumber!: number;

    @Column({ type: 'varchar' })
    status!: PlanVersionStatus;

    @Column({ type: 'varchar' })
    basis!: PlanBasis;

    @Column({ type: 'text', nullable: true })
    justification!: string | null;

    // Frozen at submit: the baseline, the filters and slices, the measure definition versions, the allocation method.
    @Column({ type: 'jsonb', nullable: true })
    snapshot!: PlanSnapshot | null;

    @Column({ type: 'int', nullable: true })
    previousVersionId!: number | null;

    @Column({ type: 'varchar' })
    createdByAdministratorId!: string;

    // Uuids of the territory range changes the author took into account when submitting this revision.
    @Column({ type: 'jsonb', default: () => `'[]'` })
    acknowledgedRangeChanges!: string[];

    @Column({ type: 'timestamp', nullable: true })
    submittedAt!: Date | null;

    // The deciding user of the approvals service, not necessarily a mivend administrator.
    @Column({ type: 'varchar', nullable: true })
    decidedBy!: string | null;

    @Column({ type: 'timestamp', nullable: true })
    decidedAt!: Date | null;
}
