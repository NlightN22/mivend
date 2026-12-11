import { DeepPartial } from '@vendure/common/lib/shared-types';
import { UuidEntity } from 'shared';
import { Column, Entity, Index } from 'typeorm';

import type { TerritoryTaskSendStatus } from './external-territory-task-episode.entity';

// One external "decide the commitment" task of one commitment and manager; the pending columns are the outbox of its next revision.
@Entity()
@Index('IDX_external_commitment_decision_task_key', ['businessKey'], { unique: true })
@Index('IDX_external_commitment_decision_task_commitment', ['commitmentUuid'])
@Index('IDX_external_commitment_decision_task_sweep', ['nextRetryAt'], {
    where: `"sendStatus" IN ('queued', 'sent')`,
})
export class ExternalCommitmentDecisionTask extends UuidEntity {
    constructor(input?: DeepPartial<ExternalCommitmentDecisionTask>) {
        super(input);
    }

    @Column({ type: 'uuid' })
    commitmentUuid!: string;

    @Column({ type: 'int' })
    commitmentId!: number;

    // The ERP user id the task was sent to; another manager later means a new row and a new business key.
    @Column({ type: 'varchar' })
    ownerErpId!: string;

    @Column({ type: 'varchar' })
    businessKey!: string;

    @Column({ type: 'varchar', default: 'open' })
    status!: 'open' | 'closed';

    @Column({ type: 'varchar', nullable: true })
    closedOutcome!: string | null;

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

    @Column({ type: 'int', default: 0 })
    plannerRequeues!: number;

    @Column({ type: 'timestamptz', nullable: true })
    lastSentAt!: Date | null;
}
