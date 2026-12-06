import { DeepPartial } from '@vendure/common/lib/shared-types';
import { UuidEntity } from 'shared';
import { Column, Entity, Index } from 'typeorm';

import type { SliceSetApprovalStatus } from '../types';

// A request to approve one content version of a slice set; only a result of the approvals service moves it.
@Entity()
@Index('IDX_sales_slice_set_approval_number', ['number'], { unique: true })
@Index('IDX_sales_slice_set_approval_revision', ['setId', 'revision'], { unique: true })
@Index('IDX_sales_slice_set_approval_one_open', ['setId'], {
    unique: true,
    where: `"status" = 'pending'`,
})
export class SalesSliceSetApproval extends UuidEntity {
    constructor(input?: DeepPartial<SalesSliceSetApproval>) {
        super(input);
    }

    @Column({ type: 'varchar' })
    number!: string;

    @Column({ type: 'int' })
    setId!: number;

    // How many times approval of this set was asked for; the documentVersion of the request.
    @Column({ type: 'int' })
    revision!: number;

    // The content version of the set the request was made for.
    @Column({ type: 'int' })
    contentVersion!: number;

    @Column({ type: 'varchar' })
    status!: SliceSetApprovalStatus;

    @Column({ type: 'varchar' })
    initiatorAdministratorId!: string;

    @Column({ type: 'timestamp', nullable: true })
    decidedAt!: Date | null;

    @Column({ type: 'varchar', nullable: true })
    decidedBy!: string | null;

    @Column({ type: 'text', nullable: true })
    comment!: string | null;

    @Column({ type: 'boolean', default: false })
    auto!: boolean;
}
