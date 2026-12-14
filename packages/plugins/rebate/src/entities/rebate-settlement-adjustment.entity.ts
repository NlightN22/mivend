import { DeepPartial } from '@vendure/common/lib/shared-types';
import { UuidEntity } from 'shared';
import { Column, Entity, Index } from 'typeorm';

const money = { to: (v: number) => v, from: (v: string) => Number(v) };

// A manual correction of a calculation before its confirmation; rows are only added, never edited.
@Entity('rebate_settlement_adjustment')
@Index('IDX_rebate_settlement_adjustment_settlement', ['settlementUuid'])
export class RebateSettlementAdjustment extends UuidEntity {
    constructor(input?: DeepPartial<RebateSettlementAdjustment>) {
        super(input);
    }

    @Column({ type: 'uuid' })
    settlementUuid!: string;

    @Column({ type: 'bigint', transformer: money })
    amount!: number;

    @Column({ type: 'varchar' })
    reason!: string;

    @Column({ type: 'int', nullable: true })
    createdByUserId!: number | null;
}
