import { DeepPartial } from '@vendure/common/lib/shared-types';
import { UuidEntity } from 'shared';
import { Column, Entity, Index } from 'typeorm';

import type { AssortmentCounts } from '../rebate-assortment';
import type { OverlapTrace } from '../overlap/rebate-overlap-types';

const money = { to: (v: number) => v, from: (v: string) => Number(v) };
const kilograms = {
    to: (v: number | null) => v,
    from: (v: string | null) => (v === null ? null : Number(v)),
};

// One accrual per agreement version and slice, so a repeat run never double-accrues; a return books a linked reversal row.
@Entity('rebate_accrual_slice')
@Index(
    'IDX_rebate_accrual_slice_period',
    ['agreementUuid', 'agreementVersion', 'sliceFrom', 'sliceTo', 'kind'],
    {
        unique: true,
    },
)
@Index('IDX_rebate_accrual_slice_program', ['programUuid'])
export class RebateAccrualSlice extends UuidEntity {
    constructor(input?: DeepPartial<RebateAccrualSlice>) {
        super(input);
    }

    @Column({ type: 'uuid' })
    agreementUuid!: string;

    @Column({ type: 'int' })
    agreementVersion!: number;

    @Column({ type: 'date' })
    sliceFrom!: string;

    @Column({ type: 'date' })
    sliceTo!: string;

    // 'accrual' or 'reversal'; a reversal points at the accrual it corrects.
    @Column({ type: 'varchar', default: 'accrual' })
    kind!: string;

    @Column({ type: 'uuid', nullable: true })
    correctsSliceUuid!: string | null;

    @Column({ type: 'bigint', transformer: money })
    factBase!: number;

    // Net shipped kilograms behind the slice of a volume document.
    @Column({ type: 'numeric', precision: 15, scale: 3, nullable: true, transformer: kilograms })
    volumeKg!: number | null;

    // Volume only: money of goods without a weight, left out of the kilograms and the payout.
    @Column({
        type: 'bigint',
        nullable: true,
        transformer: {
            to: (v: number | null) => v,
            from: (v: string | null) => (v === null ? null : Number(v)),
        },
    })
    unweighedAmount!: number | null;

    @Column({ type: 'numeric', precision: 9, scale: 4 })
    ratePercent!: string;

    @Column({ type: 'bigint', transformer: money })
    amountAccrued!: number;

    // The date the fact was computed for; stale data is unknown, never zero.
    @Column({ type: 'timestamp' })
    factDataDate!: Date;

    @Column({ type: 'uuid', nullable: true })
    settlementUuid!: string | null;

    // Set for a mass program; "agreementUuid" then holds the participation uuid.
    @Column({ type: 'uuid', nullable: true })
    programUuid!: string | null;

    // Item counts of an assortment fact; null for a turnover one.
    @Column({ type: 'jsonb', nullable: true })
    assortment!: AssortmentCounts | null;

    // The compatibility policy decision that cut the amount, null when no overlap approval applied.
    @Column({ type: 'jsonb', nullable: true })
    overlapTrace!: OverlapTrace | null;
}
