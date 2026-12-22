import { DeepPartial } from '@vendure/common/lib/shared-types';
import { UuidEntity } from 'shared';
import { Column, Entity, Index } from 'typeorm';

export type TerritoryTaskKind =
    | 'territory.unassigned'
    | 'territory.range-gain'
    | 'exchange.stuck-row';

export type TerritoryTaskSendStatus = 'idle' | 'queued' | 'sent' | 'failed';

// One episode of an external list task of one recipient (territories without or gaining something); the pending columns are the outbox of the next revision.
@Entity()
@Index('IDX_external_territory_task_episode_subject', ['taskKind', 'subjectErpId', 'episode'], {
    unique: true,
})
@Index('IDX_external_territory_task_episode_key', ['businessKey'], { unique: true })
@Index('IDX_external_territory_task_episode_sweep', ['nextRetryAt'], {
    where: `"sendStatus" IN ('queued', 'sent')`,
})
export class ExternalTerritoryTaskEpisode extends UuidEntity {
    constructor(input?: DeepPartial<ExternalTerritoryTaskEpisode>) {
        super(input);
    }

    @Column({ type: 'varchar', default: 'territory.unassigned' })
    taskKind!: TerritoryTaskKind;

    // The ERP user id of the head the task is for, or a department id for counterparties without a manager.
    @Column({ type: 'varchar' })
    subjectErpId!: string;

    @Column({ type: 'varchar', default: 'department' })
    subjectKind!: 'assignee' | 'department';

    @Column({ type: 'int' })
    episode!: number;

    @Column({ type: 'varchar' })
    businessKey!: string;

    @Column({ type: 'varchar', default: 'open' })
    status!: 'open' | 'closed';

    @Column({ type: 'varchar', nullable: true })
    closedOutcome!: string | null;

    // The last allocated revision; it only grows and is never reused for other content.
    @Column({ type: 'int', default: 0 })
    revision!: number;

    @Column({ type: 'varchar', nullable: true })
    ackedHash!: string | null;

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

    @Column({ type: 'timestamptz', nullable: true })
    lastSentAt!: Date | null;

    @Column({ type: 'int', default: 0 })
    itemsTotal!: number;
}
