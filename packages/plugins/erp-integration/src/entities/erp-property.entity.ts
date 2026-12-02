import { DeepPartial } from '@vendure/common/lib/shared-types';
import { VendureEntity } from '@vendure/core';
import { Column, Entity, Index } from 'typeorm';

// Mirror of the ERP property catalog (`object-property` stream); name is the facet key.
@Entity()
export class ErpProperty extends VendureEntity {
    constructor(input?: DeepPartial<ErpProperty>) {
        super(input);
    }

    @Index({ unique: true })
    @Column({ type: 'varchar' })
    entityId!: string;

    @Column({ type: 'varchar' })
    name!: string;

    @Column({ type: 'boolean', default: true })
    isActive!: boolean;
}
