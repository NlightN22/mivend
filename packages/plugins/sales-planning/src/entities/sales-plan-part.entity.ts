import { DeepPartial } from '@vendure/common/lib/shared-types';
import { UuidEntity } from 'shared';
import { Column, Entity, Index } from 'typeorm';

import type { PlanPartKind, PlanPartStatus } from '../types';

// One submitted part of a plan version: the anchor line and everything below it; revision counts the resubmissions.
@Entity()
@Index('IDX_sales_plan_part_anchor', ['versionId', 'anchorLineId'], { unique: true })
@Index('IDX_sales_plan_part_ordinal', ['versionId', 'ordinal'], { unique: true })
@Index('IDX_sales_plan_part_number', ['number'], { unique: true })
@Index('IDX_sales_plan_part_plan', ['planId'])
export class SalesPlanPart extends UuidEntity {
    constructor(input?: DeepPartial<SalesPlanPart>) {
        super(input);
    }

    @Column({ type: 'int' })
    planId!: number;

    @Column({ type: 'int' })
    versionId!: number;

    @Column({ type: 'int' })
    anchorLineId!: number;

    @Column({ type: 'int' })
    ordinal!: number;

    @Column({ type: 'varchar' })
    number!: string;

    @Column({ type: 'varchar' })
    kind!: PlanPartKind;

    @Column({ type: 'int', default: 1 })
    revision!: number;

    @Column({ type: 'varchar', default: 'submitted' })
    status!: PlanPartStatus;

    @Column({ type: 'varchar' })
    submittedByAdministratorId!: string;

    @Column({ type: 'timestamptz', nullable: true })
    submittedAt!: Date | null;

    @Column({ type: 'timestamptz', nullable: true })
    decidedAt!: Date | null;

    @Column({ type: 'varchar', nullable: true })
    decidedBy!: string | null;

    @Column({ type: 'text', nullable: true })
    returnComment!: string | null;
}
