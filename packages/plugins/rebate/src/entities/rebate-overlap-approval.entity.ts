import { DeepPartial } from '@vendure/common/lib/shared-types';
import { UuidEntity } from 'shared';
import { Column, Entity, Index } from 'typeorm';

import type { OverlapItem } from '../overlap/rebate-overlap-types';

export type RebateOverlapStatus = 'approval' | 'approved' | 'rejected' | 'cancelled' | 'superseded';

// Permission to pay overlapping rebates of one partner under a compatibility policy; the documents are frozen into items.
@Entity('rebate_overlap_approval')
@Index('IDX_rebate_overlap_approval_number', ['number'], { unique: true })
@Index('IDX_rebate_overlap_approval_partner', ['partnerUuid', 'status'])
export class RebateOverlapApproval extends UuidEntity {
    constructor(input?: DeepPartial<RebateOverlapApproval>) {
        super(input);
    }

    @Column({ type: 'varchar' })
    number!: string;

    @Column({ type: 'uuid' })
    partnerUuid!: string;

    @Column({ type: 'varchar', default: 'approval' })
    status!: RebateOverlapStatus;

    @Column({ type: 'varchar' })
    mode!: string;

    @Column({ type: 'numeric', precision: 9, scale: 4, nullable: true })
    capPercent!: string | null;

    @Column({ type: 'jsonb' })
    priority!: string[];

    @Column({ type: 'jsonb' })
    items!: OverlapItem[];

    @Column({ type: 'varchar' })
    currency!: string;

    // Null: some document of the set has no known maximum, so the total payout is unknown.
    @Column({ type: 'bigint', nullable: true })
    totalPayout!: string | null;

    @Column({ type: 'varchar', nullable: true })
    approvalRequestId!: string | null;

    @Column({ type: 'int', nullable: true })
    createdByUserId!: number | null;
}
