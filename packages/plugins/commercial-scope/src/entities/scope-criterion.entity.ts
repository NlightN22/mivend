import { DeepPartial } from '@vendure/common/lib/shared-types';
import { VendureEntity } from '@vendure/core';
import { Column, Entity, Index } from 'typeorm';

@Entity('scope_criterion')
export class ScopeCriterion extends VendureEntity {
    constructor(input?: DeepPartial<ScopeCriterion>) {
        super(input);
    }

    @Index('IDX_scope_criterion_scope')
    @Column({ type: 'int' })
    scopeId!: number;

    @Column({ type: 'int' })
    groupId!: number;

    @Index('IDX_scope_criterion_slice')
    @Column({ type: 'varchar' })
    sliceKey!: string;

    @Column({ type: 'int', default: 1 })
    sliceVersion!: number;

    @Column({ type: 'varchar' })
    operator!: string;

    @Column({ type: 'jsonb', nullable: true })
    valueJson!: unknown;

    @Column({ type: 'boolean', default: false })
    exclude!: boolean;

    @Column({ type: 'int', default: 0 })
    sort!: number;
}
