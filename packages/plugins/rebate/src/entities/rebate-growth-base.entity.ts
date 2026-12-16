import { DeepPartial } from '@vendure/common/lib/shared-types';
import { VendureEntity } from '@vendure/core';
import { Column, Entity, Index } from 'typeorm';

const money = { to: (v: number) => v, from: (v: string) => Number(v) };

// The comparison figure of one settlement interval, fixed once after the interval ended and never recomputed.
@Entity('rebate_growth_base')
@Index('IDX_rebate_growth_base_interval', ['agreementUuid', 'periodFrom', 'periodTo'], {
    unique: true,
})
export class RebateGrowthBase extends VendureEntity {
    constructor(input?: DeepPartial<RebateGrowthBase>) {
        super(input);
    }

    @Column({ type: 'uuid' })
    agreementUuid!: string;

    @Column({ type: 'date' })
    periodFrom!: string;

    @Column({ type: 'date' })
    periodTo!: string;

    @Column({ type: 'date' })
    baseFrom!: string;

    @Column({ type: 'date' })
    baseTo!: string;

    @Column({ type: 'bigint', transformer: money })
    baseAmount!: number;

    // Null when the agreement stores no minimum base.
    @Column({
        type: 'bigint',
        nullable: true,
        transformer: {
            to: (v: number | null) => v,
            from: (v: string | null) => (v === null ? null : Number(v)),
        },
    })
    minimumBase!: number | null;

    // The base the growth is measured against: the larger of the read figure and the minimum base.
    @Column({ type: 'bigint', transformer: money })
    effectiveBase!: number;

    @Column({ type: 'varchar' })
    basePeriod!: string;

    @Column({ type: 'varchar' })
    currency!: string;

    @Column({ type: 'timestamp' })
    dataDate!: Date;

    @Column({ type: 'varchar' })
    source!: string;
}
