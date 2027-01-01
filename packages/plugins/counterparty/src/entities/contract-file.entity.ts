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

    // SHA-256 of the received bytes, computed by the server; null for files stored before it existed.
    @Index('IDX_contract_file_sha256', { where: '"sha256" IS NOT NULL' })
    @Column({ type: 'varchar', length: 64, nullable: true })
    sha256!: string | null;

    // 'own-form' or 'client-form'; set with the confirmation.
    @Column({ type: 'varchar', nullable: true })
    origin!: string | null;

    @Column({ type: 'date', nullable: true })
    signedOn!: string | null;

    @Column({ type: 'timestamptz', nullable: true })
    confirmedAt!: Date | null;

    @Column({ type: 'varchar', nullable: true })
    confirmedByAdministratorId!: string | null;

    // Advisory read of the scan's QR code (#548 B1): pending | found | partial | mismatch | no-code | unreadable.
    @Column({ type: 'varchar', nullable: true })
    verificationStatus!: string | null;

    @Column({ type: 'timestamptz', nullable: true })
    verifiedAt!: Date | null;

    @Column({ type: 'jsonb', nullable: true })
    verificationFacts!: Record<string, unknown> | null;

    // Set when a staff member confirmed a scan whose code named another document.
    @Column({ type: 'boolean', default: false })
    mismatchAcknowledged!: boolean;
}
