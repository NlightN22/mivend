import { DeepPartial } from '@vendure/common/lib/shared-types';
import { UuidEntity } from 'shared';
import { Column, Entity, Index } from 'typeorm';

export type ExternalTransferApprovalRequestStatus =
    | 'queued'
    | 'sent'
    | 'accepted'
    | 'completed'
    | 'failed';

// Outbox row of one submitted territory transfer; documentUuid and documentVersion are the approval documentId and documentVersion.
@Entity()
@Index('IDX_external_transfer_approval_request_doc', ['documentUuid', 'documentVersion'], {
    unique: true,
})
@Index('IDX_external_transfer_approval_request_sweep', ['nextRetryAt'], {
    where: `"status" IN ('queued', 'sent')`,
})
export class ExternalTransferApprovalRequest extends UuidEntity {
    constructor(input?: DeepPartial<ExternalTransferApprovalRequest>) {
        super(input);
    }

    @Column({ type: 'int' })
    transferId!: number;

    @Column({ type: 'uuid' })
    documentUuid!: string;

    @Column({ type: 'int' })
    documentVersion!: number;

    @Column({ type: 'jsonb' })
    requestBody!: Record<string, unknown>;

    @Column({ type: 'uuid' })
    idempotencyKey!: string;

    @Column({ type: 'varchar', default: 'queued' })
    status!: ExternalTransferApprovalRequestStatus;

    @Index('IDX_external_transfer_approval_request_approval_id')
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

    // Set when the author withdrew the request; the sender then calls the cancel endpoint once the approval id is known.
    @Column({ type: 'timestamptz', nullable: true })
    cancelRequestedAt!: Date | null;

    @Column({ type: 'uuid', nullable: true })
    cancelKey!: string | null;

    @Column({ type: 'timestamptz', nullable: true })
    cancelSentAt!: Date | null;

    @Column({ type: 'int', default: 0 })
    cancelAttempts!: number;

    @Column({ type: 'timestamptz', nullable: true })
    cancelNextAt!: Date | null;
}
