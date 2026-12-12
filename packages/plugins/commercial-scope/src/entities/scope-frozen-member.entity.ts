import { DeepPartial } from '@vendure/common/lib/shared-types';
import { VendureEntity } from '@vendure/core';
import { Column, Entity, Index } from 'typeorm';

// Subjects that matched when the scope was frozen; the subject type is the scope's.
@Entity('scope_frozen_member')
@Index('IDX_scope_frozen_member_subject', ['scopeId', 'subjectId'], { unique: true })
export class ScopeFrozenMember extends VendureEntity {
    constructor(input?: DeepPartial<ScopeFrozenMember>) {
        super(input);
    }

    @Column({ type: 'int' })
    scopeId!: number;

    @Column({ type: 'int' })
    subjectId!: number;
}
