import { DeepPartial } from '@vendure/common/lib/shared-types';
import { VendureEntity } from '@vendure/core';
import { Column, Entity, Index } from 'typeorm';

// Mirror of the `object-property-value` and `multiple-property-value` catalogs. A multiple value
// has memberIds (its own name is not shown); a plain value has propertyId (the ERP owner).
@Entity()
export class ErpPropertyValue extends VendureEntity {
    constructor(input?: DeepPartial<ErpPropertyValue>) {
        super(input);
    }

    @Index({ unique: true })
    @Column({ type: 'varchar' })
    entityId!: string;

    @Index()
    @Column({ type: 'varchar', nullable: true })
    propertyId!: string | null;

    @Column({ type: 'varchar' })
    name!: string;

    @Column({ type: 'boolean', default: true })
    isActive!: boolean;

    @Column({ type: 'jsonb', nullable: true })
    memberIds!: string[] | null;
}
