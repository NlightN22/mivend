import { DeepPartial } from '@vendure/common/lib/shared-types';
import { UuidEntity } from 'shared';
import { Column, Entity, Index } from 'typeorm';

import type { PlanCancellationStatus } from '../types';

// A request to cancel the approved version of a plan; only a result of the approvals service moves it.
@Entity()
@Index('IDX_sales_plan_cancellation_number', ['number'], { unique: true })
@Index('IDX_sales_plan_cancellation_revision', ['versionId', 'revision'], { unique: true })
@Index('IDX_sales_plan_cancellation_one_open', ['versionId'], {
    unique: true,
    where: `"status" = 'pending'`,
})
@Index('IDX_sales_plan_cancellation_plan', ['planId'])
export class SalesPlanCancellation extends UuidEntity {
    constructor(input?: DeepPartial<SalesPlanCancellation>) {
        super(input);
    }

    @Column({ type: 'varchar' })
    number!: string;

    @Column({ type: 'int' })
    planId!: number;

    @Column({ type: 'int' })
    versionId!: number;

    // How many times a cancellation of this version was asked for; the documentVersion of the request.
    @Column({ type: 'int' })
    revision!: number;

    @Column({ type: 'text' })
    reason!: string;

    @Column({ type: 'varchar' })
    status!: PlanCancellationStatus;

    @Column({ type: 'varchar' })
    initiatorAdministratorId!: string;

    @Column({ type: 'timestamp', nullable: true })
    decidedAt!: Date | null;

    @Column({ type: 'varchar', nullable: true })
    decidedBy!: string | null;

    // The approver's comment, or why the request ended without a decision.
    @Column({ type: 'text', nullable: true })
    comment!: string | null;

    // The service settled it without a step.
    @Column({ type: 'boolean', default: false })
    auto!: boolean;
}
