import type { CommitmentTerms } from '../rebate-fulfilment';
import { DeepPartial } from '@vendure/common/lib/shared-types';
import { UuidEntity } from 'shared';
import type { ScaleMethod } from '../rebate-scale';
import { Column, Entity, Index } from 'typeorm';

import type { AssortmentTerms } from '../rebate-assortment';
import type { GrowthTerms } from '../rebate-growth';
import { nullableMoney } from './rebate-program.entity';

export type RebateAgreementStatus =
    | 'draft'
    | 'checking'
    | 'approval'
    | 'active'
    | 'suspended'
    | 'ended';

// The partner owns the agreement; a significant change is a new version with a new approval.
@Entity('rebate_agreement')
@Index('IDX_rebate_agreement_number', ['number'], { unique: true })
@Index('IDX_rebate_agreement_partner', ['partnerUuid', 'status'])
export class RebateAgreement extends UuidEntity {
    constructor(input?: DeepPartial<RebateAgreement>) {
        super(input);
    }

    @Column({ type: 'varchar' })
    number!: string;

    @Column({ type: 'int', default: 1 })
    version!: number;

    @Column({ type: 'uuid' })
    partnerUuid!: string;

    @Column({ type: 'varchar' })
    currency!: string;

    @Column({ type: 'varchar', default: 'draft' })
    status!: RebateAgreementStatus;

    @Column({ type: 'uuid' })
    templateUuid!: string;

    @Column({ type: 'int' })
    templateVersion!: number;

    @Column({ type: 'date' })
    periodFrom!: string;

    @Column({ type: 'date' })
    periodTo!: string;

    @Column({ type: 'varchar' })
    settlementInterval!: string;

    // Owner uuid of the ApplicabilityScope (ownerType 'rebate-agreement').
    @Column({ type: 'uuid', nullable: true })
    scopeUuid!: string | null;

    @Column({ type: 'varchar' })
    metric!: string;

    // Item list and target of the metric 'assortment'; null for any other.
    @Column({ type: 'jsonb', nullable: true })
    assortment!: AssortmentTerms | null;

    // Base source and minimum base of the metric 'growth'; null for any other.
    @Column({ type: 'jsonb', nullable: true })
    growth!: GrowthTerms | null;

    // Steps of the scale; the rate applies to the whole turnover.
    @Column({ type: 'jsonb' })
    scale!: Array<{ threshold: number; ratePercent: number }>;

    // Copied from the template version: how the scale turns turnover into money.
    @Column({ type: 'varchar', default: 'whole-turnover' })
    scaleMethod!: ScaleMethod;

    // Maximum payout in minor units; null means explicitly no limit.
    @Column({
        type: 'bigint',
        nullable: true,
        transformer: {
            to: (v: number | null) => v,
            from: (v: string | null) => (v === null ? null : Number(v)),
        },
    })
    limitAmount!: number | null;

    // Goal is a partner commitment (link plus a copied target) or a figure typed here, never both.
    @Column({ type: 'uuid', nullable: true })
    goalPartnerCommitmentUuid!: string | null;

    // Commitment fulfilment only: the terms copied from the partner commitment.
    @Column({ type: 'jsonb', nullable: true })
    commitmentTerms!: CommitmentTerms | null;

    // Target of the linked partner commitment in minor units, copied when the agreement is saved or filed.
    @Column({
        type: 'bigint',
        nullable: true,
        transformer: {
            to: (v: number | null) => v,
            from: (v: string | null) => (v === null ? null : Number(v)),
        },
    })
    goalSnapshotAmount!: number | null;

    @Column({
        type: 'bigint',
        nullable: true,
        transformer: {
            to: (v: number | null) => v,
            from: (v: string | null) => (v === null ? null : Number(v)),
        },
    })
    goalAmount!: number | null;

    // Counterparty of the partner the bonus is credited to; fixed with the approved version.
    @Column({ type: 'int', nullable: true })
    recipientCounterpartyId!: number | null;

    // The agreement may be the reason a price goes below the floor; the approver sees it.
    @Column({ type: 'boolean', default: false })
    belowFloorAllowed!: boolean;

    // Who pays for the agreement, in percent; information only, no price or accrual effect (#529).
    @Column({ type: 'numeric', precision: 5, scale: 2, nullable: true, transformer: nullableMoney })
    fundingOwnPercent!: number | null;

    @Column({ type: 'numeric', precision: 5, scale: 2, nullable: true, transformer: nullableMoney })
    fundingSupplierPercent!: number | null;

    @Column({ type: 'varchar', nullable: true })
    approvalRequestId!: string | null;

    @Column({ type: 'boolean', default: false })
    publishedToClient!: boolean;

    @Column({ type: 'int', nullable: true })
    createdByUserId!: number | null;

    // The running agreement these terms replace from their start; that one ends the day before.
    @Column({ type: 'uuid', nullable: true })
    supersedesUuid!: string | null;
}
