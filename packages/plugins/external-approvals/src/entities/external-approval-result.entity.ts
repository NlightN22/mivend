import { DeepPartial } from '@vendure/common/lib/shared-types';
import { UuidEntity } from 'shared';
import { Column, Entity, Index } from 'typeorm';

export type ExternalApprovalResultStatus = 'applied' | 'stale' | 'rejected' | 'foreign';

// The one place that says which result rows are errors: 'foreign' (another source's approval) is not one.
export const ERROR_RESULT_STATUSES: readonly ExternalApprovalResultStatus[] = ['rejected'];

// Inbox and reconciliation source of the result consumer; only a rejected row keeps its raw message body (for redrive).
@Entity()
export class ExternalApprovalResult extends UuidEntity {
    constructor(input?: DeepPartial<ExternalApprovalResult>) {
        super(input);
    }

    @Index('IDX_external_approval_result_event_id', { unique: true })
    @Column({ type: 'varchar' })
    eventId!: string;

    @Index('IDX_external_approval_result_approval_id')
    @Column({ type: 'varchar' })
    approvalId!: string;

    @Column({ type: 'uuid', nullable: true })
    requestUuid!: string | null;

    @Column({ type: 'varchar' })
    eventType!: string;

    @Column({ type: 'varchar' })
    outcome!: string;

    @Column({ type: 'int', nullable: true })
    entityVersion!: number | null;

    @Column({ type: 'varchar' })
    status!: ExternalApprovalResultStatus;

    @Column({ type: 'text', nullable: true })
    reason!: string | null;

    @Column({ type: 'text', nullable: true })
    rawPayload!: string | null;

    @Column({ type: 'timestamptz' })
    receivedAt!: Date;
}
