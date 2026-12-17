import { DeepPartial } from '@vendure/common/lib/shared-types';
import { UuidEntity } from 'shared';
import { Column, Entity, Index } from 'typeorm';

export type RebateAcceptanceChannel = 'client' | 'manager-on-behalf';

// Write-once consent of a partner to one version of the terms of a program; the row is never updated.
@Entity('rebate_program_acceptance')
@Index('IDX_rebate_program_acceptance_number', ['number'], { unique: true })
@Index('IDX_rebate_program_acceptance_terms', ['programUuid', 'partnerUuid', 'termsVersion'], {
    unique: true,
})
@Index('IDX_rebate_program_acceptance_partner', ['partnerUuid'])
export class RebateProgramAcceptance extends UuidEntity {
    constructor(input?: DeepPartial<RebateProgramAcceptance>) {
        super(input);
    }

    @Column({ type: 'varchar' })
    number!: string;

    @Column({ type: 'uuid' })
    programUuid!: string;

    @Column({ type: 'int' })
    termsVersion!: number;

    @Column({ type: 'uuid' })
    partnerUuid!: string;

    @Column({ type: 'varchar' })
    channel!: RebateAcceptanceChannel;

    @Column({ type: 'int', nullable: true })
    acceptedByCustomerId!: number | null;

    @Column({ type: 'int', nullable: true })
    acceptedByUserId!: number | null;

    @Column({ type: 'varchar' })
    acceptedByName!: string;

    @Column({ type: 'timestamp' })
    acceptedAt!: Date;

    @Column({ type: 'varchar', nullable: true })
    note!: string | null;
}
