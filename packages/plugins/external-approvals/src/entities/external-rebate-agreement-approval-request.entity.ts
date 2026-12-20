import { DeepPartial } from '@vendure/common/lib/shared-types';
import { UuidEntity } from 'shared';
import { Column, Entity, Index } from 'typeorm';

export type ExternalRebateAgreementApprovalRequestStatus =
    | 'queued'
    | 'sent'
    | 'accepted'
    | 'completed'
    | 'failed';

// Outbox row of one filed rebate agreement version; documentUuid and documentVersion are the approval documentId and documentVersion.
@Entity()
@Index('IDX_external_rebate_agreement_approval_request_doc', ['documentUuid', 'documentVersion'], {
    unique: true,
})
@Index('IDX_external_rebate_agreement_approval_request_sweep', ['nextRetryAt'], {
    where: `"status" IN ('queued', 'sent')`,
})
export class ExternalRebateAgreementApprovalRequest extends UuidEntity {
    constructor(input?: DeepPartial<ExternalRebateAgreementApprovalRequest>) {
        super(input);
    }

    @Column({ type: 'uuid' })
    documentUuid!: string;

    @Column({ type: 'int' })
    documentVersion!: number;

    @Column({ type: 'jsonb' })
    requestBody!: Record<string, unknown>;

    @Column({ type: 'uuid' })
    idempotencyKey!: string;

    @Column({ type: 'varchar', default: 'queued' })
    status!: ExternalRebateAgreementApprovalRequestStatus;

    @Index('IDX_external_rebate_agreement_approval_request_approval_id')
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

    @Column({ type: 'text', nullable: true })
    decisionComment!: string | null;

    // Set when the document was withdrawn; the key makes the cancel call repeatable.
    @Column({ type: 'uuid', nullable: true })
    cancelKey!: string | null;

    @Column({ type: 'varchar', nullable: true })
    cancelReason!: string | null;

    @Column({ type: 'timestamptz', nullable: true })
    cancelRequestedAt!: Date | null;

    @Column({ type: 'timestamptz', nullable: true })
    cancelledAt!: Date | null;

    @Column({ type: 'timestamptz', nullable: true })
    cancelNextRetryAt!: Date | null;

    @Column({ type: 'int', default: 0 })
    cancelRetryCount!: number;

    @Column({ type: 'text', nullable: true })
    cancelError!: string | null;
}
