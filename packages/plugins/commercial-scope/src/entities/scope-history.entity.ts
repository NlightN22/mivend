import { DeepPartial } from '@vendure/common/lib/shared-types';
import { VendureEntity } from '@vendure/core';
import { Column, Entity, Index } from 'typeorm';

// Append-only history of what a scope was at each version (saved, frozen, unfrozen).
@Entity('scope_history')
@Index('IDX_scope_history_version', ['scopeId', 'version', 'event'], { unique: true })
export class ScopeHistory extends VendureEntity {
    constructor(input?: DeepPartial<ScopeHistory>) {
        super(input);
    }

    @Column({ type: 'int' })
    scopeId!: number;

    @Column({ type: 'int' })
    version!: number;

    @Column({ type: 'varchar' })
    event!: string;

    @Column({ type: 'jsonb' })
    snapshot!: Record<string, unknown>;

    @Column({ type: 'int', nullable: true })
    byUserId!: number | null;
}
