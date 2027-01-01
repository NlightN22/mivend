import { DeepPartial } from '@vendure/common/lib/shared-types';
import { UuidEntity } from 'shared';
import { Column, Entity, Index } from 'typeorm';

// One printed paper form of special terms (or a blank one); the stored PDF is what is shown later, never a new render.
@Entity('special_terms_form')
@Index('IDX_special_terms_form_entry', ['entryId', 'issuedAt'])
export class SpecialTermsForm extends UuidEntity {
    constructor(input?: DeepPartial<SpecialTermsForm>) {
        super(input);
    }

    // DiscountRegistryEntry.id of the terms; null for a blank form.
    @Column({ type: 'int', nullable: true })
    entryId!: number | null;

    @Column({ type: 'varchar' })
    number!: string;

    // Key of the PDF in the private files bucket.
    @Column({ type: 'varchar' })
    fileKey!: string;

    @Column({ type: 'timestamp' })
    issuedAt!: Date;

    @Column({ type: 'varchar' })
    issuedByName!: string;

    // What was printed: the body language and the SHA-256 of the body and of the issued PDF; null only for prints before the QR.
    @Column({ type: 'varchar', nullable: true })
    language!: string | null;

    @Column({ type: 'varchar', length: 64, nullable: true })
    bodySha256!: string | null;
    @Column({ type: 'varchar', nullable: true })
    bodySource!: string | null;

    @Column({ type: 'varchar', length: 64, nullable: true })
    contentSha256!: string | null;
}
