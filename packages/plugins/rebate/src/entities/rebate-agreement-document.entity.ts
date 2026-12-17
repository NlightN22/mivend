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

    // Key of the PDF in the private files bucket.
    @Column({ type: 'varchar' })
    fileKey!: string;

    @Column({ type: 'timestamp' })
    issuedAt!: Date;

    @Column({ type: 'varchar' })
    issuedByName!: string;

    @Column({ type: 'varchar', nullable: true })
    organizationName!: string | null;
}
