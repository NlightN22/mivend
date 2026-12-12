import { DeepPartial } from '@vendure/common/lib/shared-types';
import { VendureEntity } from '@vendure/core';
import { Column, Entity, Index } from 'typeorm';

@Entity('scope_group')
export class ScopeGroup extends VendureEntity {
    constructor(input?: DeepPartial<ScopeGroup>) {
        super(input);
    }

    @Index('IDX_scope_group_scope')
    @Column({ type: 'int' })
    scopeId!: number;

    @Column({ type: 'int', nullable: true })
    parentId!: number | null;

    @Column({ type: 'varchar' })
    operator!: string;

    @Column({ type: 'int', default: 0 })
    sort!: number;
}
