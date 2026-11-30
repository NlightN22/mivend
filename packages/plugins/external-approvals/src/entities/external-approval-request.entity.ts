import { DeepPartial } from '@vendure/common/lib/shared-types';
import { UuidEntity } from 'shared';
import { Column, Entity, Index } from 'typeorm';

export type ExternalApprovalRequestStatus =
    | 'queued'
    | 'sent'
    | 'accepted'
    | 'not-required'
    | 'completed'
    | 'failed';

export type ExternalApprovalOutcome =
    | 'approved'
    | 'rejected'
    | 'returned'
    | 'cancelled'
    | 'manager-approved';

@Entity()
@Index('IDX_external_approval_request_doc_version', ['orderUuid', 'approvalType', 'version'], {
    unique: true,
})
@Index('IDX_external_approval_request_sweep', ['nextRetryAt'], {
    where: `"status" IN ('queued', 'sent', 'failed')`,
})
@Index('IDX_external_approval_request_cancel', ['cancelNextRetryAt'], {
    where: `"cancelKey" IS NOT NULL AND "cancelledAt" IS NULL`,
})
@Index('IDX_external_approval_request_open', ['status', 'sentAt'], {
    where: `"status" IN ('accepted', 'failed')`,
})
export class ExternalApprovalRequest extends UuidEntity {
    constructor(input?: DeepPartial<ExternalApprovalRequest>) {
        super(input);
    }

    @Index('IDX_external_approval_request_number', { unique: true })
    @Column({ type: 'varchar' })
    number!: string;

    @Index('IDX_external_approval_request_order')
    @Column({ type: 'int' })
    orderId!: number;

    @Column({ type: 'uuid' })
    orderUuid!: string;

    @Column({ type: 'varchar' })
    approvalType!: string;

    @Column({ type: 'int' })
    version!: number;

    @Column({ type: 'varchar' })
    bodyHash!: string;

    @Column({ type: 'jsonb' })
    requestBody!: Record<string, unknown>;

    @Column({ type: 'uuid' })
    idempotencyKey!: string;

    @Column({ type: 'varchar', default: 'queued' })
    status!: ExternalApprovalRequestStatus;

    @Index('IDX_external_approval_request_approval_id')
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
    outcome!: ExternalApprovalOutcome | null;

    @Column({ type: 'text', nullable: true })
    outcomeReason!: string | null;

    @Column({ type: 'timestamptz', nullable: true })
    completedAt!: Date | null;

    @Column({ type: 'uuid', nullable: true })
    cancelKey!: string | null;

    @Column({ type: 'text', nullable: true })
    cancelReason!: string | null;

    @Column({ type: 'timestamptz', nullable: true })
    cancelRequestedAt!: Date | null;

    @Column({ type: 'timestamptz', nullable: true })
    cancelNextRetryAt!: Date | null;

    @Column({ type: 'int', default: 0 })
    cancelRetryCount!: number;

    @Column({ type: 'text', nullable: true })
    cancelError!: string | null;

    @Column({ type: 'timestamptz', nullable: true })
    cancelledAt!: Date | null;
}
