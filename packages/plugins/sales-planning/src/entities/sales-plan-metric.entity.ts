import { DeepPartial } from '@vendure/common/lib/shared-types';
import { VendureEntity } from '@vendure/core';
import { Column, Entity, Index } from 'typeorm';

// A plannable measure; the list is data, not code. definitionVersion is bumped when the formula or source changes.
@Entity()
@Index('IDX_sales_plan_metric_code', ['code'], { unique: true })
export class SalesPlanMetric extends VendureEntity {
    constructor(input?: DeepPartial<SalesPlanMetric>) {
        super(input);
    }

    @Column({ type: 'varchar' })
    code!: string;

    @Column({ type: 'varchar' })
    name!: string;

    // Ratios are recomputed from their parts, never summed.
    @Column({ type: 'boolean' })
    additive!: boolean;

    // The analytics measure that returns the fact of this metric; null while the service has none.
    @Column({ type: 'varchar', nullable: true })
    factSource!: string | null;

    @Column({ type: 'int', default: 1 })
    definitionVersion!: number;
}
