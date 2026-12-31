import { DeepPartial } from '@vendure/common/lib/shared-types';
import { Column, Entity, Index } from 'typeorm';
import { SearchKeyColumn, UuidEntity } from 'shared';

import type { ContractCloseReason } from '../contract-close-rules';

@Entity()
export class Contract extends UuidEntity {
    constructor(input?: DeepPartial<Contract>) {
        super(input);
    }

    // Null until the ERP answers for a contract created in mivend.
    @Index({ unique: true })
    @Column({ type: 'varchar', nullable: true })
    erpId!: string | null;

    @Index('IDX_contract_number', { unique: true })
    @Column({ type: 'varchar' })
    number!: string;

    // Counts committed portal changes; only ContractEditService moves it, the stream never does.
    @Column({ type: 'int', default: 0 })
    version!: number;

    @Column({ type: 'date', nullable: true })
    contractDate!: string | null;

    // Null only for a contract imported from the ERP without a term (status 'unknown-term').
    @Column({ type: 'date', nullable: true })
    validFrom!: string | null;

    @Column({ type: 'date', nullable: true })
    validTo!: string | null;

    @Column({ type: 'varchar', nullable: true })
    settlementMode!: string | null;

    // Resolved local Counterparty.id, never a raw ERP erpId — see ContractStreamHandler, which
    // resolves counterparty_id via CounterpartyService.findByErpId before upserting.
    @Index()
    @Column({ type: 'varchar' })
    counterpartyId!: string;

    @Column({ type: 'varchar' })
    organizationId!: string;

    @Column({ type: 'varchar' })
    priceTypeId!: string;

    // String, not bigint like Counterparty.creditLimit — matches ContractChanged.credit_limit's
    // own float-avoidance shape (docs/ai/erp-streams-map.md).
    @Column({ type: 'varchar', nullable: true })
    creditLimit!: string | null;

    // Computed by CreditLimitRecomputeService: creditLimit after clamping controlled-individually
    // sublimits into the counterparty's pool; null when inactive or no limit.
    @Column({ type: 'numeric', precision: 18, scale: 2, nullable: true })
    effectiveCreditLimit!: string | null;

    @Column({ type: 'varchar', nullable: true })
    currency!: string | null;

    @Column({ type: 'boolean', default: true })
    isActive!: boolean;

    // #50's per-contract credit-gate signal — never inferred from creditLimit being set (see
    // docs/ai/erp-streams-map.md's "Per-contract credit limits" section).
    @Column({ type: 'boolean', nullable: true })
    controlledIndividually!: boolean | null;

    @Column({ type: 'int', nullable: true })
    debtDaysLimit!: number | null;

    // Set to the contract version written by an approved limit change; the outbound snapshot carries the credit fields while set.
    @Column({ type: 'int', nullable: true })
    creditChangeVersion!: number | null;

    // What mivend means the ERP to hold, apart from the ERP's echo in creditLimit/debtDaysLimit; written only by an applied limit change.
    @Column({ type: 'varchar', nullable: true })
    intendedCreditLimit!: string | null;

    @Column({ type: 'int', nullable: true })
    intendedDebtDaysLimit!: number | null;

    // The contract version that wrote the intended pair; the key of one idempotent re-send.
    @Column({ type: 'int', nullable: true })
    intendedVersion!: number | null;

    @Column({ type: 'varchar', nullable: true })
    name!: string | null;

    @SearchKeyColumn()
    searchKey!: string | null;

    @Column({ type: 'varchar' })
    contractKind!: string;

    @Column({ type: 'varchar', nullable: true })
    paymentKind!: string | null;

    @Column({ type: 'int', nullable: true })
    paymentDelayDays!: number | null;

    @Column({ type: 'varchar' })
    contractType!: string;

    // ERP-decided: a buyer/commission contract. Absent (null) is never a customer contract.
    @Column({ type: 'boolean', nullable: true })
    isCustomerContract!: boolean | null;

    // Renewal terms kept in mivend only; the notice days are set exactly when autoRenewal is on.
    @Column({ type: 'boolean', default: false })
    autoRenewal!: boolean;

    @Column({ type: 'int', nullable: true })
    renewalNoticeDays!: number | null;

    // Equipment handed on a non-credit contract, written off by a share of the brand turnover; portal-owned.
    @Column({ type: 'bigint', nullable: true })
    equipmentValueMinor!: string | null;

    @Column({ type: 'numeric', precision: 5, scale: 2, nullable: true })
    equipmentWriteOffPercent!: string | null;

    // Legal facts of the printed contract; portal-owned, never written by the ERP stream (#497).
    @Column({ type: 'text', nullable: true })
    signerName!: string | null;

    @Column({ type: 'text', nullable: true })
    signerBasis!: string | null;

    @Column({ type: 'varchar', nullable: true })
    signingChannel!: string | null;

    @Column({ type: 'date', nullable: true })
    signedOn!: string | null;

    @Column({ type: 'varchar', nullable: true })
    templateVersion!: string | null;

    @Column({ type: 'text', nullable: true })
    terminationReason!: string | null;

    @Column({ type: 'date', nullable: true })
    terminatedOn!: string | null;

    @Column({ type: 'numeric', precision: 5, scale: 2, nullable: true })
    vatRatePercent!: string | null;

    @Column({ type: 'text', nullable: true })
    deliveryTerms!: string | null;

    @Column({ type: 'varchar', nullable: true })
    noticeEmail!: string | null;

    // Set by the closer to the term's end; local, so the ERP stream cannot reopen a finished contract.
    @Column({ type: 'date', nullable: true })
    finishedOn!: string | null;

    // Why the last closing pass left an ended contract open.
    @Column({ type: 'text', array: true, nullable: true })
    closeBlockers!: ContractCloseReason[] | null;

    @Column({ type: 'varchar', nullable: true })
    brandManufacturerId!: string | null;
}
