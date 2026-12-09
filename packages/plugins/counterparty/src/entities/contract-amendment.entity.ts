import { DeepPartial } from '@vendure/common/lib/shared-types';
import { UuidEntity } from 'shared';
import { Column, Entity, Index } from 'typeorm';

// Append-only: rows are inserted by ContractAmendmentService and a database trigger refuses update and delete.
@Entity()
@Index('IDX_contract_amendment_batch_contract', ['batchUuid', 'contractId'], {
    unique: true,
    where: '"batchUuid" IS NOT NULL',
})
export class ContractAmendment extends UuidEntity {
    constructor(input?: DeepPartial<ContractAmendment>) {
        super(input);
    }

    @Index('IDX_contract_amendment_number', { unique: true })
    @Column({ type: 'varchar' })
    number!: string;

    @Index('IDX_contract_amendment_contract')
    @Column({ type: 'int' })
    contractId!: number;

    @Column({ type: 'date' })
    effectiveFrom!: string;

    @Column({ type: 'varchar' })
    type!: string;

    @Column({ type: 'jsonb' })
    beforeValues!: Record<string, unknown>;

    @Column({ type: 'jsonb' })
    afterValues!: Record<string, unknown>;

    @Column({ type: 'varchar', length: 1000, nullable: true })
    reason!: string | null;

    // Set by a bulk run: one amendment per batch and contract, whatever the retries.
    @Column({ type: 'uuid', nullable: true })
    batchUuid!: string | null;

    @Column({ type: 'varchar', nullable: true })
    createdByAdministratorId!: string | null;
}
