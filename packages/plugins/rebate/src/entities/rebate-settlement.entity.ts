import { DeepPartial } from '@vendure/common/lib/shared-types';
import { UuidEntity } from 'shared';
import { Column, Entity, Index } from 'typeorm';

import type { AssortmentCounts } from '../rebate-assortment';
import type { GrowthBaseFigure } from '../rebate-growth';
import type { OverlapTrace } from '../overlap/rebate-overlap-types';

const money = { to: (v: number) => v, from: (v: string) => Number(v) };
const kilograms = {
    to: (v: number | null) => v,
    from: (v: string | null) => (v === null ? null : Number(v)),
};

// Created once per agreement and period by the scheduled task; a confirmed settlement is immutable.
@Entity('rebate_settlement')
@Index('IDX_rebate_settlement_number', ['number'], { unique: true })
@Index('IDX_rebate_settlement_period', ['agreementUuid', 'periodFrom', 'periodTo'], {
    unique: true,
    where: `"kind" = 'regular'`,
})
@Index('IDX_rebate_settlement_recovery', ['correctsSettlementUuid', 'recalculationVersion'], {
    unique: true,
    where: `"kind" = 'recovery'`,
})
@Index('IDX_rebate_settlement_program', ['programUuid'])
export class RebateSettlement extends UuidEntity {
    constructor(input?: DeepPartial<RebateSettlement>) {
        super(input);
    }

    @Column({ type: 'varchar' })
    number!: string;

    @Column({ type: 'uuid' })
    agreementUuid!: string;

    @Column({ type: 'int' })
    agreementVersion!: number;

    @Column({ type: 'date' })
    periodFrom!: string;

    @Column({ type: 'date' })
    periodTo!: string;

    @Column({ type: 'bigint', transformer: money })
    factBase!: number;

    // Net shipped kilograms of a volume settlement; null for another metric.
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
    settledBefore!: number;

    @Column({ type: 'bigint', transformer: money })
    amount!: number;

    // 'created' (to be prepared), 'approval', 'returned' (for rework) or 'confirmed' (final).
    @Column({ type: 'varchar', default: 'created' })
    status!: string;

    @Column({ type: 'bigint', default: 0, transformer: money })
    adjustmentAmount!: number;

    @Column({ type: 'int', default: 0 })
    revision!: number;

    @Column({ type: 'varchar', nullable: true })
    reviewNote!: string | null;

    @Column({ type: 'int', nullable: true })
    reviewedByUserId!: number | null;

    @Column({ type: 'timestamp', nullable: true })
    reviewedAt!: Date | null;

    @Column({ type: 'varchar', default: 'not_sent' })
    erpTransferStatus!: string;

    @Column({ type: 'varchar', nullable: true })
    erpId!: string | null;

    // Why the ERP refused it (conflict, stale, invalid, unknown-reference) or the posted document number.
    @Column({ type: 'varchar', nullable: true })
    erpTransferNote!: string | null;

    // The original settlement a recovery withholds from.
    @Column({ type: 'uuid', nullable: true })
    correctsSettlementUuid!: string | null;

    // 'regular' pays, 'recovery' withholds a paid rebate on returns and has a negative amount.
    @Column({ type: 'varchar', default: 'regular' })
    kind!: string;

    @Column({ type: 'int', default: 0 })
    recalculationVersion!: number;

    // Set for a mass program; "agreementUuid" then holds the participation uuid.
    @Column({ type: 'uuid', nullable: true })
    programUuid!: string | null;

    // Item counts of an assortment fact; null for a turnover one.
    @Column({ type: 'jsonb', nullable: true })
    assortment!: AssortmentCounts | null;

    // The fixed base of a growth settlement, with its source and data date; null for another metric.
    @Column({ type: 'jsonb', nullable: true })
    baseFigure!: GrowthBaseFigure | null;

    // The compatibility policy decision that cut the amount, null when no overlap approval applied.
    @Column({ type: 'jsonb', nullable: true })
    overlapTrace!: OverlapTrace | null;
}
