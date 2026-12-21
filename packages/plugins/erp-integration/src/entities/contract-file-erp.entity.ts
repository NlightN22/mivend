import { DeepPartial } from '@vendure/common/lib/shared-types';
import { VendureEntity } from '@vendure/core';
import { Column, Entity, Index } from 'typeorm';

export type ContractFileErpStatus = 'pending' | 'downloaded' | 'failed';

// One file of the `contract-file` stream, keyed by the ERP file id; the bytes live in the ContractFile row.
@Entity()
export class ContractFileErp extends VendureEntity {
    constructor(input?: DeepPartial<ContractFileErp>) {
        super(input);
    }

    @Index({ unique: true })
    @Column({ type: 'varchar' })
    entityId!: string;

    @Column({ type: 'varchar' })
    version!: string;

    @Column({ type: 'varchar', nullable: true })
    contractErpId!: string | null;

    @Column({ type: 'varchar', nullable: true })
    fileName!: string | null;

    @Column({ type: 'varchar', nullable: true })
    mimeType!: string | null;

    @Column({ type: 'int', nullable: true })
    sizeBytes!: number | null;

    @Column({ type: 'varchar', nullable: true })
    contentHash!: string | null;

    @Column({ type: 'timestamp', nullable: true })
    addedAt!: Date | null;

    @Column({ type: 'text', nullable: true })
    downloadUrl!: string | null;

    @Column({ type: 'timestamp', nullable: true })
    downloadUrlExpiresAt!: Date | null;

    @Column({ type: 'boolean', default: false })
    isDeleted!: boolean;

    @Index()
    @Column({ type: 'varchar' })
    status!: ContractFileErpStatus;

    // The ContractFile this stream created; never one uploaded in the portal.
    @Column({ type: 'uuid', nullable: true })
    contractFileUuid!: string | null;

    @Column({ type: 'timestamp', nullable: true })
    syncQueuedAt!: Date | null;

    @Column({ type: 'text', nullable: true })
    lastError!: string | null;
}
