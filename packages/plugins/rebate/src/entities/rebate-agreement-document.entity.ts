import { DeepPartial } from '@vendure/common/lib/shared-types';
import { UuidEntity } from 'shared';
import { Column, Entity, Index } from 'typeorm';

// One printed document of an agreement; the stored PDF is what is shown later, never a new render of a newer template.
@Entity('rebate_agreement_document')
@Index('IDX_rebate_agreement_document_agreement', ['agreementUuid', 'issuedAt'])
export class RebateAgreementDocument extends UuidEntity {
    constructor(input?: DeepPartial<RebateAgreementDocument>) {
        super(input);
    }

    @Column({ type: 'uuid' })
    agreementUuid!: string;

    @Column({ type: 'varchar' })
    templateKind!: string;

    // Null only for prints issued before documents were numbered.
    @Column({ type: 'varchar', nullable: true })
    number!: string | null;

    // 'YYYY-MM' of an accrual report; null for other documents.
    @Column({ type: 'varchar', nullable: true })
    reportMonth!: string | null;

    // Key of the PDF in the private files bucket.
    @Column({ type: 'varchar' })
    fileKey!: string;

    @Column({ type: 'timestamp' })
    issuedAt!: Date;

    @Column({ type: 'varchar' })
    issuedByName!: string;

    @Column({ type: 'varchar', nullable: true })
    organizationName!: string | null;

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
