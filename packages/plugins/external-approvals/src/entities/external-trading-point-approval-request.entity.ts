import { DeepPartial } from '@vendure/common/lib/shared-types';
import { UuidEntity } from 'shared';
import { Column, Entity, Index } from 'typeorm';

export type ExternalTradingPointApprovalRequestStatus =
    | 'queued'
    | 'sent'
    | 'accepted'
    | 'completed'
    | 'failed';

// Outbox row of one trading point change; documentUuid is the change uuid sent as the approval documentId.
@Entity()
@Index('IDX_external_trading_point_request_change', ['changeId'], { unique: true })
@Index('IDX_external_trading_point_request_sweep', ['nextRetryAt'], {
    where: `"status" IN ('queued', 'sent')`,
})
export class ExternalTradingPointApprovalRequest extends UuidEntity {
    constructor(input?: DeepPartial<ExternalTradingPointApprovalRequest>) {
        super(input);
    }

    @Column({ type: 'int' })
    changeId!: number;

    @Column({ type: 'uuid' })
    documentUuid!: string;

    @Column({ type: 'jsonb' })
    requestBody!: Record<string, unknown>;

    @Column({ type: 'uuid' })
    idempotencyKey!: string;

    @Column({ type: 'varchar', default: 'queued' })
    status!: ExternalTradingPointApprovalRequestStatus;

    @Index('IDX_external_trading_point_request_approval_id')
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

    @Column({ type: 'timestamptz', nullable: true })
    cancelSentAt!: Date | null;

    @Column({ type: 'timestamptz', nullable: true })
    cancelNextAt!: Date | null;

    @Column({ type: 'int', default: 0 })
    cancelAttempts!: number;
}
