import { DeepPartial } from '@vendure/common/lib/shared-types';
import { UuidEntity } from 'shared';
import { Column, Entity, Index } from 'typeorm';

export type PartnerCreditChangeStatus =
    | 'submitted'
    | 'approved'
    | 'rejected'
    | 'returned'
    | 'cancelled'
    | 'stale';

export type PartnerCreditStaleCode = 'PARTNER_RETIRED' | 'BASELINE_CHANGED' | 'CAP_EXCEEDED';

export interface PartnerCreditStaleFact {
    figure?: 'amount' | 'days';
    capLevel?: 'counterparty';
    exceededBy?: number;
}

export interface PartnerCreditChangePayload {
    currency: string;
    justification: string;
    partnerName: string;
    partnerNumber: string;
    currentAmount: string | null;
    requestedAmount: string | null;
    currentTermDays: number | null;
    requestedTermDays: number | null;
    stale?: { code: PartnerCreditStaleCode; facts: PartnerCreditStaleFact[] };
}

// A partner credit figure change filed in the approvals service; its uuid is the approval documentId.
@Entity()
@Index('IDX_partner_credit_change_request_open', ['partnerId'], {
    unique: true,
    where: `"status" = 'submitted'`,
})
export class PartnerCreditChangeRequest extends UuidEntity {
    constructor(input?: DeepPartial<PartnerCreditChangeRequest>) {
        super(input);
    }

    @Index('IDX_partner_credit_change_request_number', { unique: true })
    @Column({ type: 'varchar' })
    number!: string;

    @Column({ type: 'int', default: 1 })
    version!: number;

    @Column({ type: 'varchar', default: 'submitted' })
    status!: PartnerCreditChangeStatus;

    @Column({ type: 'int' })
    partnerId!: number;

    @Column({ type: 'jsonb' })
    payload!: PartnerCreditChangePayload;

    @Column({ type: 'varchar' })
    initiatorErpId!: string;

    @Column({ type: 'varchar', nullable: true })
    approvalId!: string | null;

    @Column({ type: 'varchar', length: 1000, nullable: true })
    statusReason!: string | null;

    @Column({ type: 'timestamptz', nullable: true })
    decidedAt!: Date | null;
}
