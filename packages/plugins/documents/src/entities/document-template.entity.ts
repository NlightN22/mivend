import { DeepPartial } from '@vendure/common/lib/shared-types';
import { UuidEntity } from 'shared';
import { Column, Entity, Index } from 'typeorm';

// One active template body per kind and language; a new body replaces the file and resets the approval.
@Entity('document_template')
@Index('IDX_document_template_kind_language', ['kind', 'language'], { unique: true })
export class DocumentTemplate extends UuidEntity {
    constructor(input?: DeepPartial<DocumentTemplate>) {
        super(input);
    }

    @Column({ type: 'varchar' })
    kind!: string;

    @Column({ type: 'varchar', length: 8, default: 'ru' })
    language!: string;

    // Key of the body in the private files bucket.
    @Column({ type: 'varchar' })
    fileKey!: string;

    @Column({ type: 'varchar' })
    fileName!: string;

    @Column({ type: 'varchar', length: 64 })
    bodySha256!: string;

    @Column({ type: 'boolean', default: false })
    approved!: boolean;

    @Column({ type: 'varchar', nullable: true })
    approvedByName!: string | null;

    @Column({ type: 'timestamp', nullable: true })
    approvedAt!: Date | null;

    @Column({ type: 'varchar' })
    uploadedByName!: string;

    @Column({ type: 'timestamp' })
    uploadedAt!: Date;
}
