import { DeepPartial } from '@vendure/common/lib/shared-types';
import { UuidEntity } from 'shared';
import { Column, Entity, Index } from 'typeorm';

export type CreditTermRequestStatus =
    | 'submitted'
    | 'approved'
    | 'rejected'
    | 'returned'
    | 'cancelled';

export interface CreditTermRequestPayload {
    requestedExtraDays: number;
    requestedAmount: number | null;
    currentTermDays: number;
    justification: string;
}

// A payment term extension filed for approval in the approvals service; its uuid is the approval documentId.
@Entity()
export class CreditTermRequest extends UuidEntity {
    constructor(input?: DeepPartial<CreditTermRequest>) {
        super(input);
    }

    @Index('IDX_credit_term_request_number', { unique: true })
    @Column({ type: 'varchar' })
    number!: string;

    @Column({ type: 'int', default: 1 })
    version!: number;

    @Column({ type: 'varchar', default: 'submitted' })
    status!: CreditTermRequestStatus;

    @Index('IDX_credit_term_request_counterparty')
    @Column({ type: 'varchar' })
    counterpartyErpId!: string;

    @Column({ type: 'jsonb' })
    payload!: CreditTermRequestPayload;

    @Column({ type: 'varchar' })
    initiatorErpId!: string;

    @Column({ type: 'varchar', nullable: true })
    approvalId!: string | null;

    @Column({ type: 'varchar', length: 1000, nullable: true })
    statusReason!: string | null;

    @Column({ type: 'timestamptz', nullable: true })
    decidedAt!: Date | null;
}
