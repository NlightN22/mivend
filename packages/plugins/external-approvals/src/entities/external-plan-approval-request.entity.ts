import { DeepPartial } from '@vendure/common/lib/shared-types';
import { UuidEntity } from 'shared';
import { Column, Entity, Index } from 'typeorm';

export type ExternalPlanApprovalRequestStatus =
    | 'queued'
    | 'sent'
    | 'accepted'
    | 'completed'
    | 'failed';

// Outbox row of one submitted sales plan part revision; documentUuid and documentVersion are the approval documentId and documentVersion.
@Entity()
@Index('IDX_external_plan_approval_request_part', ['partId', 'partRevision'], {
    unique: true,
    where: '"partId" IS NOT NULL',
})
@Index('IDX_external_plan_approval_request_sweep', ['nextRetryAt'], {
    where: `"status" IN ('queued', 'sent')`,
})
export class ExternalPlanApprovalRequest extends UuidEntity {
    constructor(input?: DeepPartial<ExternalPlanApprovalRequest>) {
        super(input);
    }

    @Index('IDX_external_plan_approval_request_version')
    @Column({ type: 'int' })
    versionId!: number;

    @Column({ type: 'int', nullable: true })
    partId!: number | null;

    @Column({ type: 'int', nullable: true })
    partRevision!: number | null;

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

    @Index('IDX_external_plan_approval_request_approval_id')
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
