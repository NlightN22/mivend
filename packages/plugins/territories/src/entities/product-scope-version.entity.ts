import { DeepPartial } from '@vendure/common/lib/shared-types';
import { UuidEntity } from 'shared';
import { Column, Entity, Index } from 'typeorm';

import type { ProductScopeRule, ProductScopeState } from '../product-scope/product-scope-types';

// A published or retired row is never edited; a change is a new draft version cloned from it.
@Entity('product_scope_version')
@Index('IDX_product_scope_version_number', ['scopeId', 'version'], { unique: true })
@Index('IDX_product_scope_version_draft', ['scopeId'], {
    unique: true,
    where: `"state" = 'draft'`,
})
@Index('IDX_product_scope_version_published', ['scopeId'], {
    unique: true,
    where: `"state" = 'published'`,
})
export class ProductScopeVersion extends UuidEntity {
    constructor(input?: DeepPartial<ProductScopeVersion>) {
        super(input);
    }

    @Column({ type: 'int' })
    scopeId!: number;

    @Column({ type: 'int' })
    version!: number;

    @Column({ type: 'varchar', default: 'draft' })
    state!: ProductScopeState;

    // The publication day; null while a draft.
    @Column({ type: 'date', nullable: true })
    validFrom!: string | null;

    // The day this version stopped applying (exclusive); null while it is the current one.
    @Column({ type: 'date', nullable: true })
    validTo!: string | null;

    @Column({ type: 'jsonb' })
    rules!: ProductScopeRule[];

    @Column({ type: 'varchar', nullable: true })
    note!: string | null;

    @Column({ type: 'int', nullable: true })
    createdByUserId!: number | null;

    @Column({ type: 'timestamp', nullable: true })
    publishedAt!: Date | null;

    @Column({ type: 'int', nullable: true })
    publishedByUserId!: number | null;

    @Column({ type: 'timestamp', nullable: true })
    retiredAt!: Date | null;

    @Column({ type: 'int', nullable: true })
    retiredByUserId!: number | null;
}
