import { DeepPartial } from '@vendure/common/lib/shared-types';
import { UuidEntity } from 'shared';
import { Column, Entity, Index } from 'typeorm';

import type { AssortmentTerms } from '../rebate-assortment';
import type { GrowthTerms } from '../rebate-growth';

export type RebateProgramStatus = 'draft' | 'approval' | 'active' | 'suspended' | 'ended';

export const nullableMoney = {
    to: (v: number | null) => v,
    from: (v: string | null) => (v === null ? null : Number(v)),
};

// One program with per-participant accounting; participants are a scope (ownerType 'rebate-program'), never a copy of an agreement.
@Entity('rebate_program')
@Index('IDX_rebate_program_number', ['number'], { unique: true })
@Index('IDX_rebate_program_status', ['status'])
export class RebateProgram extends UuidEntity {
    constructor(input?: DeepPartial<RebateProgram>) {
        super(input);
    }

    @Column({ type: 'varchar' })
    number!: string;

    @Column({ type: 'int', default: 1 })
    version!: number;

    @Column({ type: 'varchar', default: 'draft' })
    status!: RebateProgramStatus;

    @Column({ type: 'uuid' })
    templateUuid!: string;

    @Column({ type: 'int' })
    templateVersion!: number;

    @Column({ type: 'varchar' })
    currency!: string;

    @Column({ type: 'date' })
    periodFrom!: string;

    @Column({ type: 'date' })
    periodTo!: string;

    @Column({ type: 'varchar' })
    settlementInterval!: string;

    @Column({ type: 'varchar' })
    metric!: string;

    // Item list and target of the metric 'assortment'; null for any other.
    @Column({ type: 'jsonb', nullable: true })
    assortment!: AssortmentTerms | null;

    // Comparison base rule of the metric 'growth'; null for any other. Each participant has a base of its own.
    @Column({ type: 'jsonb', nullable: true })
    growth!: GrowthTerms | null;

    // The rate of the highest step reached applies to the whole turnover, as in an agreement.
    @Column({ type: 'jsonb' })
    scale!: Array<{ threshold: number; ratePercent: number }>;

    // Minor units; null means explicitly no limit.
    @Column({ type: 'bigint', nullable: true, transformer: nullableMoney })
    limitPerParticipant!: number | null;

    @Column({ type: 'bigint', nullable: true, transformer: nullableMoney })
    limitProgram!: number | null;

    @Column({ type: 'varchar', default: 'threshold' })
    goalKind!: string;

    // Default goal figure of the program; a participant may carry its own.
    @Column({ type: 'bigint', nullable: true, transformer: nullableMoney })
    goalAmount!: number | null;

    @Column({ type: 'date', nullable: true })
    basePeriodFrom!: string | null;

    @Column({ type: 'date', nullable: true })
    basePeriodTo!: string | null;

    @Column({ type: 'boolean', default: false })
    zeroBaseAllowed!: boolean;

    @Column({ type: 'varchar' })
    budgetPolicy!: string;

    @Column({ type: 'boolean', default: false })
    publishedToClient!: boolean;

    // A participation accrues only after the partner accepted the current `version` of the terms.
    @Column({ type: 'boolean', default: false })
    requiresAcceptance!: boolean;

    // With it the floor of the participants reserves nothing for this program (owner 2026-12-23, #529).
    @Column({ type: 'boolean', default: false })
    belowFloorAllowed!: boolean;

    @Column({ type: 'numeric', precision: 5, scale: 2, nullable: true, transformer: nullableMoney })
    fundingOwnPercent!: number | null;

    @Column({ type: 'numeric', precision: 5, scale: 2, nullable: true, transformer: nullableMoney })
    fundingSupplierPercent!: number | null;

    @Column({ type: 'int', nullable: true })
    createdByUserId!: number | null;
}
