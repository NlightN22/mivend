import { DeepPartial } from '@vendure/common/lib/shared-types';
import { UuidEntity } from 'shared';
import type { CommitmentLevel } from 'shared';
import { Column, Entity, Index } from 'typeorm';
import { nullableMoney } from '@mivend/plugin-rebate';
import type { LadderScale } from '@mivend/plugin-rebate';

import type { BenefitType } from './discount-benefit';
import type { CommitmentMissAction } from './discount-grant.types';
import type { DocumentTemplateRef } from './document-template-values';

export type DiscountRegistryStatus =
    | 'draft'
    | 'pending'
    | 'rejected'
    | 'returned'
    | 'cancelled'
    | 'expired'
    | 'materialized';

// Read model for /discounts list only; synced by DiscountRegistryService, never written alone.
// Not a source of truth: pricing reads DiscountRule, grant applicability reads DiscountGrant.
@Entity()
export class DiscountRegistryEntry extends UuidEntity {
    constructor(input?: DeepPartial<DiscountRegistryEntry>) {
        super(input);
    }

    // Allocated when the request is filed; the grant it materializes into takes the same number.
    @Index('IDX_discount_registry_entry_number', { unique: true })
    @Column({ type: 'varchar' })
    number!: string;

    // The grant request filed in the approvals service; null for ERP-pushed rules (they start 'materialized').
    @Index()
    @Column({ type: 'varchar', nullable: true })
    grantRequestId!: string | null;

    // The DiscountRule.erpId the request materializes into; a renewal of it names this value.
    @Column({ type: 'varchar', nullable: true })
    ruleErpId!: string | null;

    // Set once the request is approved and a DiscountRule is materialized (portal-origin), or
    // immediately for ERP-pushed rules.
    @Index()
    @Column({ type: 'varchar', nullable: true })
    discountRuleId!: string | null;

    // active/expiring-soon/expired are derived from validTo at query time, not stored.
    // So no background job is needed to keep them correct as time passes.
    @Column({ type: 'varchar' })
    status!: DiscountRegistryStatus;

    // Price type, percent and period are null only while a draft is incomplete.
    @Column({ type: 'varchar', nullable: true })
    priceTypeCode!: string | null;

    @Column({ type: 'varchar', nullable: true })
    facetCode!: string | null;

    @Column({ type: 'varchar', nullable: true })
    facetValueCode!: string | null;

    @Column({ type: 'int', nullable: true })
    percent!: number | null;

    @Column({ type: 'varchar', default: 'additional-discount' })
    benefitType!: BenefitType;

    @Column({ type: 'int', nullable: true })
    fixedPrice!: number | null;

    // The threshold steps of terms given as a ladder; `percent` is then the top step's.
    @Column({ type: 'jsonb', nullable: true })
    ladder!: LadderScale | null;

    @Column({ type: 'varchar', length: 3, nullable: true })
    currencyCode!: string | null;

    @Column({ type: 'jsonb', nullable: true })
    productIds!: string[] | null;

    @Column({ type: 'timestamp', nullable: true })
    validFrom!: Date | null;

    @Column({ type: 'timestamp', nullable: true })
    validTo!: Date | null;

    @Column({ type: 'varchar', nullable: true })
    justification!: string | null;

    // Special terms: a snapshot of what the request was given against, written when it is filed (the request row holds the same).
    @Column({ type: 'varchar', length: 200, nullable: true })
    title!: string | null;

    @Column({ type: 'int', nullable: true })
    contractCommitmentId!: number | null;

    @Column({ type: 'varchar', nullable: true })
    contractNumber!: string | null;

    @Column({ type: 'varchar', nullable: true })
    commitmentNumber!: string | null;

    @Column({ type: 'varchar', length: 500, nullable: true })
    commitmentExceptionReason!: string | null;

    // The template version the document was made from; a newer version never changes the document.
    @Column({ type: 'jsonb', nullable: true })
    template!: DocumentTemplateRef | null;

    // A note for people; no job reads it (#491).
    @Column({ type: 'varchar', length: 20, nullable: true })
    commitmentMissAction!: CommitmentMissAction | null;

    @Column({ type: 'varchar', length: 20, nullable: true })
    commitmentLevel!: CommitmentLevel | null;

    // The request ASKED to sell under the floor price (stored as asked). Not what was approved: the floor check reads only grant_floor_line of the grant, never this column.
    @Column({ type: 'boolean', default: false })
    allowsBelowFloor!: boolean;

    // Who pays, in percent; information only, no price or accrual effect (#529).
    @Column({ type: 'numeric', precision: 5, scale: 2, nullable: true, transformer: nullableMoney })
    fundingOwnPercent!: number | null;

    @Column({ type: 'numeric', precision: 5, scale: 2, nullable: true, transformer: nullableMoney })
    fundingSupplierPercent!: number | null;

    // A manager shows the settled terms to the named customers; never set before the approval is settled.
    @Column({ type: 'boolean', default: false })
    publishedToClient!: boolean;

    // Ended early by a manager: the rule and the grant end at this moment, validTo stays as approved.
    @Column({ type: 'timestamp', nullable: true })
    stoppedAt!: Date | null;

    // Suspended while its commitment is judged unfulfilled; validTo stays as approved (#546).
    @Column({ type: 'timestamp', nullable: true })
    frozenAt!: Date | null;

    @Column({ type: 'varchar', length: 500, nullable: true })
    stopReason!: string | null;

    @Column({ type: 'varchar', nullable: true })
    stoppedByName!: string | null;

    // Denormalized copy of counterpartyIds so the list can resolve names without a per-row query.
    // Source of truth stays in DiscountGrant / ApprovalRequest payload; null means company-wide.
    @Column({ type: 'simple-json', nullable: true })
    counterpartyIds!: string[] | null;

    // Search-only snapshot of names, so search can ILIKE this table without joining Counterparty.
    // Accepted staleness after renames; UI display names are always resolved live, never from here.
    @Column({ type: 'varchar', nullable: true })
    customerNamesForSearch!: string | null;

    // Snapshot when the request is filed: who filed it. The name is for display; filters use the id. Null for ERP-pushed rules.
    @Index('IDX_discount_registry_entry_initiator')
    @Column({ type: 'varchar', nullable: true })
    initiatorAdministratorId!: string | null;

    @Column({ type: 'varchar', nullable: true })
    initiatorName!: string | null;

    // Snapshot of the partners the named counterparties belonged to when filed; accepted staleness after a merge or a move.
    @Column({ type: 'text', array: true, nullable: true })
    partnerIds!: string[] | null;

    @Column({ type: 'varchar', nullable: true })
    partnerNames!: string | null;
}
