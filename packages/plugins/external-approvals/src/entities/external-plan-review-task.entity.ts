import { DeepPartial } from '@vendure/common/lib/shared-types';
import { UuidEntity } from 'shared';
import { Column, Entity, Index } from 'typeorm';

import type { TerritoryTaskSendStatus } from './external-territory-task-episode.entity';

// One external "review the plan" task for one range change of one plan; the pending columns are the outbox of its next revision.
@Entity()
@Index('IDX_external_plan_review_task_key', ['businessKey'], { unique: true })
@Index('IDX_external_plan_review_task_change', ['changeUuid', 'planId'])
@Index('IDX_external_plan_review_task_sweep', ['nextRetryAt'], {
    where: `"sendStatus" IN ('queued', 'sent')`,
})
export class ExternalPlanReviewTask extends UuidEntity {
    constructor(input?: DeepPartial<ExternalPlanReviewTask>) {
        super(input);
    }

    @Column({ type: 'uuid' })
    changeUuid!: string;

    @Column({ type: 'int' })
    planId!: number;

    // The ERP user id the task was sent to; another owner later means a new row and a new business key.
    @Column({ type: 'varchar' })
    ownerErpId!: string;

    @Column({ type: 'varchar' })
    businessKey!: string;

    @Column({ type: 'varchar', default: 'open' })
    status!: 'open' | 'closed';

    @Column({ type: 'varchar', nullable: true })
    closedOutcome!: string | null;

    // The last allocated revision; it only grows.
    @Column({ type: 'int', default: 0 })
    revision!: number;

    @Column({ type: 'varchar', default: 'idle' })
    sendStatus!: TerritoryTaskSendStatus;

    @Column({ type: 'jsonb', nullable: true })
    pendingBody!: Record<string, unknown> | null;

    @Column({ type: 'varchar', nullable: true })
    pendingHash!: string | null;

    @Column({ type: 'boolean', default: false })
    pendingCloses!: boolean;

    @Column({ type: 'varchar', nullable: true })
    idempotencyKey!: string | null;

    @Column({ type: 'int', nullable: true })
    httpStatus!: number | null;

    @Column({ type: 'text', nullable: true })
    lastError!: string | null;

    @Column({ type: 'int', default: 0 })
    retryCount!: number;

    @Column({ type: 'timestamptz', nullable: true })
    nextRetryAt!: Date | null;

    @Column({ type: 'timestamptz', nullable: true })
    firstFailedAt!: Date | null;

    // How often the planner re-queued a failed send; it stops at a ceiling and the row stays failed.
    @Column({ type: 'int', default: 0 })
    plannerRequeues!: number;

    @Column({ type: 'timestamptz', nullable: true })
    lastSentAt!: Date | null;
}
