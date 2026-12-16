import { DeepPartial } from '@vendure/common/lib/shared-types';
import { UuidEntity } from 'shared';
import { Column, Entity, Index } from 'typeorm';

import type { TerritoryTaskSendStatus } from './external-territory-task-episode.entity';

// One episode of the external task of a partner without an open counterparty; the pending columns are the outbox of its next revision.
@Entity()
@Index('IDX_external_partner_empty_task_key', ['businessKey'], { unique: true })
@Index('IDX_external_partner_empty_task_open', ['partnerUuid'], {
    unique: true,
    where: `"status" = 'open'`,
})
@Index('IDX_external_partner_empty_task_sweep', ['nextRetryAt'], {
    where: `"sendStatus" IN ('queued', 'sent')`,
})
export class ExternalPartnerEmptyTask extends UuidEntity {
    constructor(input?: DeepPartial<ExternalPartnerEmptyTask>) {
        super(input);
    }

    @Column({ type: 'uuid' })
    partnerUuid!: string;

    @Column({ type: 'varchar' })
    businessKey!: string;

    @Column({ type: 'varchar', default: 'open' })
    status!: 'open' | 'closed';

    @Column({ type: 'varchar', nullable: true })
    closedOutcome!: string | null;

    // How the person ended the task: closed, moved-to-another-partner or counterparty-restored.
    @Column({ type: 'varchar', nullable: true })
    resolution!: string | null;

    @Column({ type: 'int', default: 0 })
    revision!: number;

    @Column({ type: 'varchar', default: 'idle' })
    sendStatus!: TerritoryTaskSendStatus;

    @Column({ type: 'jsonb', nullable: true })
    pendingBody!: Record<string, unknown> | null;

    @Column({ type: 'boolean', default: false })
    pendingCloses!: boolean;

    // Hash of the data last queued, so a repeated sweep with the same facts sends nothing.
    @Column({ type: 'varchar', nullable: true })
    bodyHash!: string | null;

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

    @Column({ type: 'timestamptz', nullable: true })
    lastSentAt!: Date | null;
}
