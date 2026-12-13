import { DeepPartial } from '@vendure/common/lib/shared-types';
import { UuidEntity } from 'shared';
import { Column, Entity, Index } from 'typeorm';

export type ExternalGrantApprovalRequestStatus =
    | 'queued'
    | 'sent'
    | 'accepted'
    | 'completed'
    | 'failed';

// Outbox row of one filed discount grant; documentUuid and documentVersion are the approval documentId and documentVersion.
@Entity()
@Index(
    'IDX_external_grant_approval_request_doc',
    ['documentUuid', 'documentVersion', 'component', 'counterpartyId'],
    { unique: true },
)
@Index('IDX_external_grant_approval_request_sweep', ['nextRetryAt'], {
    where: `"status" IN ('queued', 'sent')`,
})
export class ExternalGrantApprovalRequest extends UuidEntity {
    constructor(input?: DeepPartial<ExternalGrantApprovalRequest>) {
        super(input);
    }

    @Column({ type: 'int' })
    grantRequestId!: number;

    // 'grant' is the grant's own approval; 'floor' is one price.below-floor approval for one counterparty of the same grant request.
    @Column({ type: 'varchar', default: 'grant' })
    component!: 'grant' | 'floor';

    // 0 for the grant's own row.
    @Column({ type: 'int', default: 0 })
    counterpartyId!: number;

    // The approval documentId when it is not the request uuid itself (a floor approval: uuid:counterpartyId).
    @Column({ type: 'varchar', length: 128, nullable: true })
    documentKey!: string | null;

    @Column({ type: 'uuid' })
    documentUuid!: string;

    @Column({ type: 'int' })
    documentVersion!: number;

    @Column({ type: 'jsonb' })
    requestBody!: Record<string, unknown>;

    @Column({ type: 'uuid' })
    idempotencyKey!: string;

    @Column({ type: 'varchar', default: 'queued' })
    status!: ExternalGrantApprovalRequestStatus;

    @Index('IDX_external_grant_approval_request_approval_id')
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
