import { DeepPartial } from '@vendure/common/lib/shared-types';
import { VendureEntity } from '@vendure/core';
import { Column, Entity, Index } from 'typeorm';

// Reporting hierarchy, the state of the `employee-manager` stream: each user points UP to the direct managers.
@Entity()
export class EmployeeManager extends VendureEntity {
    constructor(input?: DeepPartial<EmployeeManager>) {
        super(input);
    }

    // The ERP user id (`erp_user.erpId`).
    @Index({ unique: true })
    @Column({ type: 'varchar' })
    erpId!: string;

    @Column({ type: 'varchar', array: true, default: '{}' })
    managerErpIds!: string[];

    // Why the list is empty (no hiring, dismissed, root row, ...); null when there are managers.
    @Column({ type: 'varchar', nullable: true })
    absenceReason!: string | null;

    @Column({ type: 'varchar', nullable: true })
    departmentErpId!: string | null;

    @Column({ type: 'varchar', nullable: true })
    positionErpId!: string | null;

    @Column({ type: 'timestamp', nullable: true })
    validFrom!: Date | null;

    @Column({ type: 'varchar', default: '' })
    sourceVersion!: string;

    @Column({ type: 'boolean', default: true })
    isActive!: boolean;

    @Column({ type: 'boolean', default: false })
    isDeleted!: boolean;
}
