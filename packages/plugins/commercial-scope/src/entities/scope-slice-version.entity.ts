import { DeepPartial } from '@vendure/common/lib/shared-types';
import { VendureEntity } from '@vendure/core';
import { Column, Entity, Index } from 'typeorm';

// Append-only: what a slice key meant at each definition version.
@Entity('scope_slice_version')
@Index('IDX_scope_slice_version_key', ['sliceKey', 'definitionVersion'], { unique: true })
export class ScopeSliceVersion extends VendureEntity {
    constructor(input?: DeepPartial<ScopeSliceVersion>) {
        super(input);
    }

    @Column({ type: 'varchar' })
    sliceKey!: string;

    @Column({ type: 'int' })
    definitionVersion!: number;

    @Column({ type: 'jsonb' })
    definition!: Record<string, unknown>;
}
