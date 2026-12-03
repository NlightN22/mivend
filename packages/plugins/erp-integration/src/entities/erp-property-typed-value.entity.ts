import { DeepPartial } from '@vendure/common/lib/shared-types';
import { VendureEntity } from '@vendure/core';
import { Column, Entity, Index } from 'typeorm';

// Number, string and boolean property rows of a product owner (catalog rows live in the value set); the
// property name is read by joining erp_property. The lower(textValue) index exists in the migration only.
@Entity()
@Index(['ownerId', 'propertyId', 'valueKey'], { unique: true })
@Index(['propertyId', 'kind', 'numberValue'])
@Index('IDX_erp_property_typed_value_text', { synchronize: false })
export class ErpPropertyTypedValue extends VendureEntity {
    constructor(input?: DeepPartial<ErpPropertyTypedValue>) {
        super(input);
    }

    @Column({ type: 'varchar' })
    ownerId!: string;

    @Column({ type: 'varchar' })
    propertyId!: string;

    @Column({ type: 'varchar' })
    kind!: TypedValueKind;

    // kind plus a digest of the value, so one property may carry several values.
    @Column({ type: 'varchar' })
    valueKey!: string;

    @Column({ type: 'text', nullable: true })
    textValue!: string | null;

    @Column({ type: 'numeric', nullable: true })
    numberValue!: string | null;

    @Column({ type: 'boolean', nullable: true })
    boolValue!: boolean | null;
}

export type TypedValueKind = 'text' | 'number' | 'boolean';
