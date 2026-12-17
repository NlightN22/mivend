import { DeepPartial } from '@vendure/common/lib/shared-types';
import { VendureEntity } from '@vendure/core';
import { Column, Entity, Index } from 'typeorm';

import type { PlanLineKind } from '../types';
import { bigintNumber } from './bigint-number.transformer';

// target comes from above, proposal from the line owner, amount is the value that counts (target by default).
@Entity()
@Index('IDX_sales_plan_line_version', ['versionId'])
@Index('IDX_sales_plan_line_parent', ['parentLineId'])
@Index('IDX_sales_plan_line_company', ['versionId', 'subjectId', 'metric'], {
    unique: true,
    where: `"kind" = 'company'`,
})
@Index('IDX_sales_plan_line_distribution', ['versionId', 'subjectId', 'metric'], {
    unique: true,
    where: `"kind" = 'distribution'`,
})
export class SalesPlanLine extends VendureEntity {
    constructor(input?: DeepPartial<SalesPlanLine>) {
        super(input);
    }

    @Column({ type: 'int' })
    versionId!: number;

    @Column({ type: 'int', nullable: true })
    parentLineId!: number | null;

    @Column({ type: 'varchar' })
    kind!: PlanLineKind;

    @Column({ type: 'varchar' })
    subjectId!: string;

    @Column({ type: 'varchar' })
    metric!: string;

    @Column({ type: 'bigint', transformer: bigintNumber })
    targetAmount!: number;

    @Column({ type: 'bigint', nullable: true, transformer: bigintNumber })
    proposalAmount!: number | null;

    @Column({ type: 'bigint', transformer: bigintNumber })
    amount!: number;
}
