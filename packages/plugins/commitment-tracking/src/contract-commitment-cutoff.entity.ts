import { DeepPartial } from '@vendure/common/lib/shared-types';
import { UuidEntity } from 'shared';
import { Column, Entity, Index } from 'typeorm';

// The last judgement of a commitment in a calendar month; a past month is never rewritten.
@Entity('contract_commitment_cutoff')
export class ContractCommitmentCutoff extends UuidEntity {
    constructor(input?: DeepPartial<ContractCommitmentCutoff>) {
        super(input);
    }

    @Index('IDX_contract_commitment_cutoff_month', ['commitmentId', 'month'], { unique: true })
    @Column({ type: 'int' })
    commitmentId!: number;

    // First day of the month.
    @Column({ type: 'date' })
    month!: string;

    // The business day of the judgement the figures belong to.
    @Column({ type: 'date' })
    cutoffDate!: string;

    @Column({ type: 'varchar' })
    state!: string;

    @Column({ type: 'numeric', precision: 12, scale: 4, nullable: true })
    ratio!: string | null;

    @Column({ type: 'numeric', precision: 18, scale: 3 })
    consumed!: string;

    @Column({ type: 'numeric', precision: 18, scale: 3 })
    planToDate!: string;

    @Column({ type: 'numeric', precision: 18, scale: 3 })
    projected!: string;
}
