import { DeepPartial } from '@vendure/common/lib/shared-types';
import { VendureEntity } from '@vendure/core';
import { Column, Entity, Index } from 'typeorm';

import type { KpiCountParams } from '../types';

// A KPI definition: data, not code. definitionVersion is bumped on every edit; a plan keeps the version it froze.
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

    // The analytics measure that returns the fact of this KPI; null while the service has none.
    @Column({ type: 'varchar', nullable: true })
    factSource!: string | null;

    @Column({ type: 'varchar', default: 'money' })
    unit!: string;

    // Set for the count unit only.
    @Column({ type: 'jsonb', nullable: true })
    countParams!: KpiCountParams | null;

    // The slice sets the fact is counted over, by set code: [{ setCode }].
    @Column({ type: 'jsonb', default: () => "'[]'" })
    factFilters!: Array<{ setCode: string }>;

    @Column({ type: 'date', nullable: true })
    validFrom!: string | null;

    @Column({ type: 'date', nullable: true })
    validTo!: string | null;

    @Column({ type: 'boolean', default: true })
    active!: boolean;

    @Column({ type: 'int', default: 1 })
    definitionVersion!: number;

    @Column({ type: 'varchar', default: 'business_date' })
    timeSemantics!: string;

    @Column({ type: 'varchar', default: 'primary_owner_by_date' })
    attributionPolicy!: string;

    @Column({ type: 'jsonb', default: () => `'["partner", "territory", "manager"]'` })
    supportedDimensions!: string[];
}
