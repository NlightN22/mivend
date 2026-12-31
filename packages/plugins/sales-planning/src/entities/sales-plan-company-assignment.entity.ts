import { DeepPartial } from '@vendure/common/lib/shared-types';
import { UuidEntity } from 'shared';
import { Column, Entity, Index } from 'typeorm';

import { bigintNumber } from './bigint-number.transformer';

// A part of the company target given to the head of one territory, per KPI; a part of the company plan version content.
@Entity()
@Index('IDX_sales_plan_company_assignment_key', ['versionId', 'territoryId', 'metric'], {
    unique: true,
})
@Index('IDX_sales_plan_company_assignment_territory', ['territoryId'])
export class SalesPlanCompanyAssignment extends UuidEntity {
    constructor(input?: DeepPartial<SalesPlanCompanyAssignment>) {
        super(input);
    }

    @Column({ type: 'int' })
    versionId!: number;

    @Column({ type: 'int' })
    territoryId!: number;

    @Column({ type: 'varchar' })
    metric!: string;

    @Column({ type: 'bigint', transformer: bigintNumber })
    amount!: number;
}
