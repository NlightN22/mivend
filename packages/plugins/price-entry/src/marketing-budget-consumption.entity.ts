import { DeepPartial } from '@vendure/common/lib/shared-types';
import { UuidEntity } from 'shared';
import { Column, Entity, Index } from 'typeorm';

export type BudgetConsumptionStatus = 'reserved' | 'refused' | 'released';

// What one confirmed order took, or was refused, from a marketing activity's budget.
@Entity('marketing_budget_consumption')
@Index('IDX_marketing_budget_consumption_key', ['activityId', 'orderId'], { unique: true })
export class MarketingBudgetConsumption extends UuidEntity {
    constructor(input?: DeepPartial<MarketingBudgetConsumption>) {
        super(input);
    }

    @Column({ type: 'int' })
    activityId!: number;

    @Index('IDX_marketing_budget_consumption_order')
    @Column({ type: 'int' })
    orderId!: number;

    // Discount money without VAT, minor units.
    @Column({
        type: 'bigint',
        transformer: { to: (v: number) => v, from: (v: string) => Number(v) },
    })
    amount!: number;

    @Column({ type: 'varchar' })
    status!: BudgetConsumptionStatus;
}
