import { DeepPartial } from '@vendure/common/lib/shared-types';
import { UuidEntity } from 'shared';
import { Column, Entity, Index } from 'typeorm';

import type { ExternalPlanApprovalRequestStatus } from './external-plan-approval-request.entity';

// Outbox row of one plan cancellation; documentUuid is the uuid of the plan version, documentVersion the request revision.
@Entity()
@Index('IDX_external_plan_cancel_request_cancellation', ['cancellationId'], { unique: true })
@Index('IDX_external_plan_cancel_request_document', ['documentUuid', 'documentVersion'], {
    unique: true,
})
@Index('IDX_external_plan_cancel_request_sweep', ['nextRetryAt'], {
    where: `"status" IN ('queued', 'sent')`,
})
export class ExternalPlanCancelRequest extends UuidEntity {
    constructor(input?: DeepPartial<ExternalPlanCancelRequest>) {
        super(input);
    }

    @Column({ type: 'int' })
    cancellationId!: number;

    @Column({ type: 'uuid' })
    documentUuid!: string;

    @Column({ type: 'int' })
    documentVersion!: number;

    @Column({ type: 'jsonb' })
    requestBody!: Record<string, unknown>;

    @Column({ type: 'uuid' })
    idempotencyKey!: string;

    @Column({ type: 'varchar', default: 'queued' })
    status!: ExternalPlanApprovalRequestStatus;

    @Index('IDX_external_plan_cancel_request_approval_id')
    @Column({ type: 'varchar', nullable: true })
    approvalId!: string | null;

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

    @Column({ type: 'timestamptz', nullable: true })
    sentAt!: Date | null;

    @Column({ type: 'varchar', nullable: true })
    outcome!: string | null;

    @Column({ type: 'timestamptz', nullable: true })
    completedAt!: Date | null;
}
