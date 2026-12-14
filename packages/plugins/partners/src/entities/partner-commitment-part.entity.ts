import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

// The distribution tree: a counterparty part (no parent, no contract) and its contract parts.
@Entity()
export class PartnerCommitmentPart {
    @PrimaryGeneratedColumn()
    id!: number;

    @Index('IDX_partner_commitment_part_commitment')
    @Column({ type: 'int' })
    partnerCommitmentId!: number;

    @Column({ type: 'int', nullable: true })
    parentPartId!: number | null;

    @Column({ type: 'int' })
    counterpartyId!: number;

    @Column({ type: 'int', nullable: true })
    contractId!: number | null;

    @Column({ type: 'varchar' })
    scope!: string;

    @Column({ type: 'varchar', nullable: true })
    brandManufacturerId!: string | null;

    @Column({ type: 'varchar', nullable: true })
    productCategoryId!: string | null;

    @Column({ type: 'numeric', precision: 18, scale: 3 })
    target!: string;

    // Contract parts only; null means the period of the partner commitment.
    @Column({ type: 'date', nullable: true })
    validFrom!: string | null;

    @Column({ type: 'date', nullable: true })
    validTo!: string | null;

    // The contract commitment signed for this part once the partner commitment is in effect.
    @Index('IDX_partner_commitment_part_contract_commitment', { unique: true })
    @Column({ type: 'int', nullable: true })
    contractCommitmentId!: number | null;
}
