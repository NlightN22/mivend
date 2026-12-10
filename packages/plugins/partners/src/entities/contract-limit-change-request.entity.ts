import { DeepPartial } from '@vendure/common/lib/shared-types';
import { UuidEntity } from 'shared';
import { Column, Entity, Index } from 'typeorm';

export type ContractLimitChangeStatus =
    | 'submitted'
    | 'approved'
    | 'rejected'
    | 'returned'
    | 'cancelled'
    | 'stale';

export interface ContractLimitChangeLine {
    level: 'counterparty' | 'contract';
    subjectId: string;
    contractId: number | null;
    name: string;
    currentLimit: number;
    requestedLimit: number;
    currentDebtDays: number;
    requestedDebtDays: number;
}

export type StaleCode = 'CONTRACT_MISSING' | 'BASELINE_CHANGED' | 'CAP_EXCEEDED';

export interface StaleFact {
    contractName?: string | null;
    contractNumber?: string | null;
    figure?: 'amount' | 'days';
    capLevel?: 'partner' | 'counterparty' | 'contract';
    exceededBy?: number;
}

export interface ContractLimitChangePayload {
    currency: string;
    justification: string;
    counterpartyName: string;
    lines: ContractLimitChangeLine[];
    stale?: { code: StaleCode; facts: StaleFact[] };
}

// A contract credit limit change filed in the approvals service; its uuid is the approval documentId.
@Entity()
export class ContractLimitChangeRequest extends UuidEntity {
    constructor(input?: DeepPartial<ContractLimitChangeRequest>) {
        super(input);
    }

    @Index('IDX_contract_limit_change_request_number', { unique: true })
    @Column({ type: 'varchar' })
    number!: string;

    @Column({ type: 'int', default: 1 })
    version!: number;

    @Column({ type: 'varchar', default: 'submitted' })
    status!: ContractLimitChangeStatus;

    @Index('IDX_contract_limit_change_request_counterparty')
    @Column({ type: 'int' })
    counterpartyId!: number;

    @Column({ type: 'jsonb' })
    payload!: ContractLimitChangePayload;

    @Column({ type: 'varchar' })
    initiatorErpId!: string;

    @Column({ type: 'varchar', nullable: true })
    approvalId!: string | null;

    @Column({ type: 'varchar', length: 1000, nullable: true })
    statusReason!: string | null;

    @Column({ type: 'timestamptz', nullable: true })
    decidedAt!: Date | null;
}
