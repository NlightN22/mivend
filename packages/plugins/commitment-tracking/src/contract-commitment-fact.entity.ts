import { DeepPartial } from '@vendure/common/lib/shared-types';
import type { LeftOut } from '@mivend/plugin-counterparty';
import { UuidEntity } from 'shared';
import { Column, Entity, Index } from 'typeorm';

// The latest evaluation of one commitment, rewritten by the daily worker; the figures stay null until the first judgement.
@Entity('contract_commitment_fact')
export class ContractCommitmentFact extends UuidEntity {
    constructor(input?: DeepPartial<ContractCommitmentFact>) {
        super(input);
    }

    @Index('IDX_contract_commitment_fact_commitment', { unique: true })
    @Column({ type: 'int' })
    commitmentId!: number;

    // GRACE | ON_TRACK | BEHIND | CRITICAL, or UNAVAILABLE | STALE when the source could not be read.
    @Column({ type: 'varchar' })
    state!: string;

    @Column({ type: 'boolean', default: false })
    unreachable!: boolean;

    @Column({ type: 'numeric', precision: 12, scale: 4, nullable: true })
    ratio!: string | null;

    @Column({ type: 'numeric', precision: 18, scale: 3, nullable: true })
    consumed!: string | null;

    @Column({ type: 'numeric', precision: 18, scale: 3, nullable: true })
    planToDate!: string | null;

    @Column({ type: 'numeric', precision: 18, scale: 3, nullable: true })
    projected!: string | null;

    @Column({ type: 'numeric', precision: 18, scale: 6, nullable: true })
    paceRequired!: string | null;

    @Column({ type: 'numeric', precision: 18, scale: 6, nullable: true })
    paceActual!: string | null;

    // Weight commitments: what the last evaluation could not count.
    @Column({ type: 'jsonb', nullable: true })
    leftOut!: LeftOut | null;

    @Column({ type: 'timestamp' })
    evaluatedAt!: Date;

    @Column({ type: 'timestamp', nullable: true })
    lastReminderAt!: Date | null;

    @Column({ type: 'timestamp', nullable: true })
    lastDecisionNoticeAt!: Date | null;

    // Projected end-of-period fulfilment as a share of the target (the actual pace carried to the end date).
    @Column({ type: 'numeric', precision: 12, scale: 4, nullable: true })
    forecastRatio!: string | null;

    @Column({ type: 'timestamp', nullable: true })
    lastForecastNoticeAt!: Date | null;

    // limits-zeroed | terminated | kept: the manager's recorded decision on an unreachable commitment; mivend only records it.
    @Column({ type: 'varchar', nullable: true })
    decisionResolution!: string | null;

    @Column({ type: 'text', nullable: true })
    decisionReason!: string | null;

    @Column({ type: 'timestamp', nullable: true })
    decidedAt!: Date | null;

    @Column({ type: 'int', nullable: true })
    decidedByUserId!: number | null;
}
