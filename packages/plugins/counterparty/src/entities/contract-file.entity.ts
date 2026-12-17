import { DeepPartial } from '@vendure/common/lib/shared-types';
import { VendureEntity } from '@vendure/core';
import { Column, Entity, Index } from 'typeorm';

// The file itself lives in ContractFileStorageService under this row's uuid.
@Entity()
export class ContractFile extends VendureEntity {
    constructor(input?: DeepPartial<ContractFile>) {
        super(input);
    }

    @Index({ unique: true })
    @Column({ type: 'uuid' })
    uuid!: string;

    @Index()
    @Column({ type: 'int' })
    contractId!: number;

    @Index('IDX_contract_file_amendment', { where: '"amendmentId" IS NOT NULL' })
    @Column({ type: 'int', nullable: true })
    amendmentId!: number | null;

    @Column({ type: 'varchar' })
    kind!: string;

    // The object the file was signed for (for example a rebate agreement); null for a file of the contract itself.
    @Column({ type: 'varchar', nullable: true })
    subjectType!: string | null;

    @Index('IDX_contract_file_subject', { where: '"subjectUuid" IS NOT NULL' })
    @Column({ type: 'uuid', nullable: true })
    subjectUuid!: string | null;

    @Column({ type: 'varchar' })
    fileName!: string;

    @Column({ type: 'varchar' })
    mimeType!: string;

    @Column({ type: 'int' })
    sizeBytes!: number;

    @Column({ type: 'varchar', nullable: true })
    uploadedByAdministratorId!: string | null;
}
