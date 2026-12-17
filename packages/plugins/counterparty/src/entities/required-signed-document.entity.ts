import { DeepPartial } from '@vendure/common/lib/shared-types';
import { UuidEntity } from 'shared';
import { Column, Entity, Index } from 'typeorm';

// Data, not code: the object type requires a signed document of this file kind on each contract it covers.
@Entity('required_signed_document')
@Index('IDX_required_signed_document_rule', ['objectType', 'fileKind'], { unique: true })
export class RequiredSignedDocument extends UuidEntity {
    constructor(input?: DeepPartial<RequiredSignedDocument>) {
        super(input);
    }

    @Column({ type: 'varchar' })
    objectType!: string;

    @Column({ type: 'varchar' })
    fileKind!: string;
}
