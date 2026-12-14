import { DeepPartial } from '@vendure/common/lib/shared-types';
import { UuidEntity } from 'shared';
import { Column, Entity, Index } from 'typeorm';

export interface CommitmentHolder {
    partnerId: number;
    until: string;
}

// Portal-owned header of a partner commitment; cancelled rows stay for the history.
@Entity()
export class PartnerCommitment extends UuidEntity {
    constructor(input?: DeepPartial<PartnerCommitment>) {
        super(input);
    }

    @Index('IDX_partner_commitment_number', { unique: true })
    @Column({ type: 'varchar' })
    number!: string;

    @Index('IDX_partner_commitment_partner')
    @Column({ type: 'int' })
    partnerId!: number;

    @Column({ type: 'varchar' })
    kind!: string;

    // 'contract' means all products, as on a contract commitment.
    @Column({ type: 'varchar' })
    scope!: string;

    @Column({ type: 'varchar', nullable: true })
    brandManufacturerId!: string | null;

    @Column({ type: 'varchar', nullable: true })
    productCategoryId!: string | null;

    // Set for kind 'amount' only.
    @Column({ type: 'varchar', nullable: true })
    currency!: string | null;

    @Column({ type: 'numeric', precision: 18, scale: 3 })
    target!: string;

    @Column({ type: 'varchar' })
    mode!: string;

    @Column({ type: 'date' })
    validFrom!: string;

    @Column({ type: 'date' })
    validTo!: string;

    // 'draft' | 'effective' | 'cancelled'
    @Column({ type: 'varchar', default: 'draft' })
    status!: string;

    @Column({ type: 'int', default: 1 })
    version!: number;

    // Partners that held it before a merge, oldest first; their sales up to `until` stay in its fact.
    @Column({ type: 'jsonb', default: () => "'[]'" })
    lineage!: CommitmentHolder[];

    // Number of the commitment it was carried from when a counterparty changed partner.
    @Column({ type: 'varchar', nullable: true })
    carriedFromNumber!: string | null;
}
