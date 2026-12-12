import { DeepPartial } from '@vendure/common/lib/shared-types';
import { VendureEntity } from '@vendure/core';
import { Column, Entity, Index } from 'typeorm';

// Catalog metadata of a code-owned slice definition; the version moves when the definition changes.
@Entity('scope_slice')
export class ScopeSlice extends VendureEntity {
    constructor(input?: DeepPartial<ScopeSlice>) {
        super(input);
    }

    @Index('IDX_scope_slice_key', { unique: true })
    @Column({ type: 'varchar' })
    key!: string;

    @Column({ type: 'varchar' })
    nameKey!: string;

    @Column({ type: 'varchar' })
    subject!: string;

    @Column({ type: 'varchar' })
    context!: string;

    @Column({ type: 'varchar' })
    valueType!: string;

    @Column({ type: 'varchar', nullable: true })
    unit!: string | null;

    @Column({ type: 'text', array: true })
    operators!: string[];

    @Column({ type: 'varchar' })
    source!: string;

    @Column({ type: 'varchar', nullable: true })
    access!: string | null;

    @Column({ type: 'varchar' })
    freshness!: string;

    @Column({ type: 'int', nullable: true })
    freshnessMaxAgeHours!: number | null;

    @Column({ type: 'varchar' })
    missingMeaning!: string;

    @Column({ type: 'int', default: 1 })
    definitionVersion!: number;

    @Column({ type: 'varchar' })
    definitionHash!: string;

    @Column({ type: 'boolean', default: true })
    isActive!: boolean;
}
