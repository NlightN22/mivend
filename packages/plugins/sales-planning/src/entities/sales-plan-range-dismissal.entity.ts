import { DeepPartial } from '@vendure/common/lib/shared-types';
import { UuidEntity } from 'shared';
import { Column, Entity, Index } from 'typeorm';

export type DismissedChangeKind = 'range' | 'transferIn' | 'transferOut';

// What the person saw when answering; the card's live counts move on afterwards.
export interface DismissedChange {
    kind: DismissedChangeKind;
    territoryName: string;
    effectiveFrom: string;
    customers: number;
    products: number;
}

// "This range change or territory transfer does not affect the plan": it ends that review for that plan only.
@Entity()
@Index('IDX_sales_plan_range_dismissal_change', ['planId', 'changeUuid'], { unique: true })
export class SalesPlanRangeDismissal extends UuidEntity {
    constructor(input?: DeepPartial<SalesPlanRangeDismissal>) {
        super(input);
    }

    @Column({ type: 'int' })
    planId!: number;

    @Column({ type: 'uuid' })
    changeUuid!: string;

    @Column({ type: 'jsonb' })
    change!: DismissedChange;

    @Column({ type: 'text' })
    comment!: string;

    @Column({ type: 'varchar' })
    dismissedByAdministratorId!: string;
}
