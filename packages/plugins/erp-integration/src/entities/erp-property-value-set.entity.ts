import { DeepPartial } from '@vendure/common/lib/shared-types';
import { VendureEntity } from '@vendure/core';
import { Column, Entity, Index } from 'typeorm';

// Catalog value rows of one product owner (free text and other owner types are never kept), resolved again when a definition arrives; the GIN index
// on rows (jsonb containment lookups) exists in the migration only.
@Entity()
@Index('IDX_erp_property_value_set_rows_gin', { synchronize: false })
export class ErpPropertyValueSet extends VendureEntity {
    constructor(input?: DeepPartial<ErpPropertyValueSet>) {
        super(input);
    }

    @Index({ unique: true })
    @Column({ type: 'varchar' })
    ownerId!: string;

    @Column({ type: 'varchar', nullable: true })
    ownerType!: string | null;

    @Column({ type: 'jsonb' })
    rows!: PropertyValueSetRow[];
}

export interface PropertyValueSetRow {
    propertyId: string;
    valueId: string;
}
