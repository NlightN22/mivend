import { DeepPartial } from '@vendure/common/lib/shared-types';
import { VendureEntity } from '@vendure/core';
import { Column, Entity, Index } from 'typeorm';

// Org-structure master data — ERP is the source of truth (see the external-integration-rules skill's "ERP is master for
// business data"), populated by the department stream, never edited manually.
@Entity()
export class Department extends VendureEntity {
    constructor(input?: DeepPartial<Department>) {
        super(input);
    }

    @Index({ unique: true })
    @Column({ type: 'varchar' })
    erpId!: string;

    @Column({ type: 'varchar' })
    name!: string;

    @Column({ type: 'varchar', nullable: true })
    parentErpId!: string | null;

    // A department created without an explicit active flag defaults to active.
    @Column({ type: 'boolean', default: true })
    isActive!: boolean;
}
