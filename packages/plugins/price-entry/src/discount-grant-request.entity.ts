import { DeepPartial } from '@vendure/common/lib/shared-types';
import { UuidEntity } from 'shared';
import { Column, Entity, Index } from 'typeorm';

import type { DiscountGrantPayload } from './discount-grant.types';

export type DiscountGrantRequestStatus =
    | 'submitted'
    | 'approved'
    | 'rejected'
    | 'returned'
    | 'cancelled'
    | 'expired';

// A customer discount grant filed for approval in the approvals service; its uuid is the approval documentId.
@Entity()
export class DiscountGrantRequest extends UuidEntity {
    constructor(input?: DeepPartial<DiscountGrantRequest>) {
        super(input);
    }

    @Index('IDX_discount_grant_request_number', { unique: true })
    @Column({ type: 'varchar' })
    number!: string;

    @Column({ type: 'int', default: 1 })
    version!: number;

    @Column({ type: 'varchar', default: 'submitted' })
    status!: DiscountGrantRequestStatus;

    @Column({ type: 'jsonb' })
    payload!: DiscountGrantPayload;

    @Column({ type: 'varchar', length: 200, nullable: true })
    title!: string | null;

    @Column({ type: 'boolean', default: false })
    allowsBelowFloor!: boolean;

    // The grant needs one floor approval per counterparty besides its own approval; it applies when all are approved.
    @Column({ type: 'int', default: 0 })
    floorRequired!: number;

    @Column({ type: 'int', default: 0 })
    floorApproved!: number;

    @Column({ type: 'boolean', default: false })
    grantApproved!: boolean;

    // The contract commitment the terms are given against (ContractCommitment.id); a missing link needs an exception reason.
    @Index('IDX_discount_grant_request_commitment')
    @Column({ type: 'int', nullable: true })
    contractCommitmentId!: number | null;

    @Column({ type: 'varchar', length: 500, nullable: true })
    commitmentExceptionReason!: string | null;

    // The erpId the rule gets when the request is approved; the approvals service stores it as discountRuleId.
    @Column({ type: 'varchar' })
    ruleErpId!: string;

    @Column({ type: 'varchar' })
    initiatorErpId!: string;

    @Column({ type: 'varchar', nullable: true })
    approvalId!: string | null;

    @Column({ type: 'varchar', length: 1000, nullable: true })
    statusReason!: string | null;

    @Column({ type: 'timestamptz', nullable: true })
    decidedAt!: Date | null;
}
