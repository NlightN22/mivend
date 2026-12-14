import { DeepPartial } from '@vendure/common/lib/shared-types';
import { UuidEntity } from 'shared';
import { Column, Entity, Index, JoinColumn, ManyToOne } from 'typeorm';

import type { AllocationMethod } from '../allocation-rules';
import { bigintNumber } from './bigint-number.transformer';
import { SalesPlanLine } from './sales-plan-line.entity';

// How the children of one line were allocated and the reserve kept back; amount = children + reserve is what approval checks.
@Entity()
@Index('IDX_sales_plan_allocation_parent', ['parentLineId'], { unique: true })
@Index('IDX_sales_plan_allocation_version', ['versionId'])
export class SalesPlanAllocation extends UuidEntity {
    constructor(input?: DeepPartial<SalesPlanAllocation>) {
        super(input);
    }

    @Column({ type: 'int' })
    versionId!: number;

    @Column({ type: 'int' })
    parentLineId!: number;

    @ManyToOne(() => SalesPlanLine, { nullable: false, onDelete: 'CASCADE' })
    @JoinColumn({ name: 'parentLineId', foreignKeyConstraintName: 'FK_sales_plan_allocation_line' })
    parentLine?: SalesPlanLine;

    @Column({ type: 'varchar' })
    method!: AllocationMethod;

    @Column({ type: 'varchar', nullable: true })
    historyBasis!: 'orders' | 'sales' | null;

    @Column({ type: 'date', nullable: true })
    historyFrom!: string | null;

    @Column({ type: 'date', nullable: true })
    historyTo!: string | null;

    @Column({ type: 'bigint', default: 0, transformer: bigintNumber })
    reserveAmount!: number;
}
