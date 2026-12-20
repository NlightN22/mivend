import { DeepPartial } from '@vendure/common/lib/shared-types';
import { UuidEntity } from 'shared';
import { Column, Entity, Index } from 'typeorm';

import { nullableMoney } from './rebate-program.entity';

// 'approval' and 'declined' belong to a rejoin, which the approvals service decides.
export type RebateParticipationStatus = 'approval' | 'joined' | 'declined' | 'exited';

// An exit stores only its date; the benefit earned before it stays.
@Entity('rebate_program_participation')
@Index('IDX_rebate_program_participation_partner', ['programUuid', 'partnerUuid'], {
    unique: true,
    where: `status <> 'exited'`,
})
@Index('IDX_rebate_program_participation_by_partner', ['partnerUuid'])
export class RebateProgramParticipation extends UuidEntity {
    constructor(input?: DeepPartial<RebateProgramParticipation>) {
        super(input);
    }

    @Column({ type: 'uuid' })
    programUuid!: string;

    @Column({ type: 'int' })
    programVersion!: number;

    @Column({ type: 'uuid' })
    partnerUuid!: string;

    @Column({ type: 'bigint', nullable: true, transformer: nullableMoney })
    baseAmount!: number | null;

    @Column({ type: 'bigint', nullable: true, transformer: nullableMoney })
    goalAmount!: number | null;

    // Set when the goal follows a partner commitment; `goalAmount` then holds the target copied at joining.
    @Column({ type: 'uuid', nullable: true })
    goalPartnerCommitmentUuid!: string | null;

    @Column({ type: 'varchar' })
    joiningMode!: string;

    @Column({ type: 'timestamp' })
    joinedAt!: Date;

    @Column({ type: 'varchar', default: 'joined' })
    status!: RebateParticipationStatus;

    @Column({ type: 'date', nullable: true })
    exitedOn!: string | null;

    // Set on a rejoin: turnover counts from this day, and `attempt` is the version of the filed approval.
    @Column({ type: 'date', nullable: true })
    countedFrom!: string | null;

    @Column({ type: 'date', nullable: true })
    previousExitDate!: string | null;

    @Column({ type: 'int', default: 1 })
    attempt!: number;

    @Column({ type: 'varchar', length: 2000, nullable: true })
    rejoinComment!: string | null;

    @Column({ type: 'int', nullable: true })
    recipientCounterpartyId!: number | null;

    @Column({ type: 'boolean', default: false })
    publishedToClient!: boolean;

    @Column({ type: 'int', nullable: true })
    joinedByUserId!: number | null;
}
