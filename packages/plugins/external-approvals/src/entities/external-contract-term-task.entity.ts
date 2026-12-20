import { DeepPartial } from '@vendure/common/lib/shared-types';
import { UuidEntity } from 'shared';
import { Column, Entity, Index } from 'typeorm';

import type { TerritoryTaskSendStatus } from './external-territory-task-episode.entity';

// One external task about one contract term; the pending columns are the outbox of its next revision.
@Entity()
@Index('IDX_external_contract_term_task_key', ['businessKey'], { unique: true })
@Index('IDX_external_contract_term_task_contract', ['contractUuid'])
@Index('IDX_external_contract_term_task_sweep', ['nextRetryAt'], {
    where: `"sendStatus" IN ('queued', 'sent')`,
})
export class ExternalContractTermTask extends UuidEntity {
    constructor(input?: DeepPartial<ExternalContractTermTask>) {
        super(input);
    }

    @Column({ type: 'uuid' })
    contractUuid!: string;

    @Column({ type: 'int' })
    contractId!: number;

    @Column({ type: 'varchar' })
    kind!: 'contract.expiry' | 'contract.closing-blocked';

    @Column({ type: 'date' })
    endDate!: string;

    // The ERP user id the task was opened for; Work refuses another one under the same key.
    @Column({ type: 'varchar' })
    ownerErpId!: string;

    @Column({ type: 'varchar' })
    businessKey!: string;

    // What the last queued revision was built from; a different value raises the revision.
    @Column({ type: 'varchar' })
    contentKey!: string;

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
