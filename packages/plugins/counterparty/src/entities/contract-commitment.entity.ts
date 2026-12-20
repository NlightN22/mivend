import { DeepPartial } from '@vendure/common/lib/shared-types';
import { UuidEntity } from 'shared';
import { Column, Entity, Index } from 'typeorm';

// Portal-owned: the ERP stream never writes it. Deactivated rows stay for the history.
@Entity()
export class ContractCommitment extends UuidEntity {
    constructor(input?: DeepPartial<ContractCommitment>) {
        super(input);
    }

    @Index('IDX_contract_commitment_number', { unique: true })
    @Column({ type: 'varchar' })
    number!: string;

    @Index('IDX_contract_commitment_contract')
    @Column({ type: 'int' })
    contractId!: number;

    @Column({ type: 'varchar' })
    kind!: string;

    @Column({ type: 'varchar' })
    scope!: string;

    // Manufacturer.externalId, set only for scope 'brand'.
    @Column({ type: 'varchar', nullable: true })
    brandManufacturerId!: string | null;

    // Category ERP id (the cat-<id> collection), set only for scope 'category'.
    @Column({ type: 'varchar', nullable: true })
    productCategoryId!: string | null;

    // Quantity (3 fraction digits) for volume, money (2 fraction digits) for amount, in the contract currency.
    @Column({ type: 'numeric', precision: 18, scale: 3 })
    target!: string;

    @Column({ type: 'varchar' })
    mode!: string;

    // Both null: the period is the contract term.
    @Column({ type: 'date', nullable: true })
    validFrom!: string | null;

    @Column({ type: 'date', nullable: true })
    validTo!: string | null;

    @Column({ type: 'boolean', default: true })
    isActive!: boolean;

    // The contract's end, set when the closer finishes it; the row and its figures stay.
    @Column({ type: 'date', nullable: true })
    closedOn!: string | null;

    // Set when the row is a part of a partner commitment; only that owner may change it.
    @Column({ type: 'int', nullable: true })
    partnerCommitmentId!: number | null;
}
