import { DeepPartial } from '@vendure/common/lib/shared-types';
import { UuidEntity } from 'shared';
import { Column, Entity, Index } from 'typeorm';

export type DiscountRegistryStatus =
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

    @Column({ type: 'varchar' })
    priceTypeCode!: string;

    @Column({ type: 'varchar', nullable: true })
    facetCode!: string | null;

    @Column({ type: 'varchar', nullable: true })
    facetValueCode!: string | null;

    @Column({ type: 'int' })
    percent!: number;

    @Column({ type: 'timestamp' })
    validFrom!: Date;

    @Column({ type: 'timestamp' })
    validTo!: Date;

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

    // The request ASKED to sell under the floor price (stored as asked). Not what was approved: the floor check reads only grant_floor_line of the grant, never this column.
    @Column({ type: 'boolean', default: false })
    allowsBelowFloor!: boolean;

    // A manager shows the settled terms to the named customers; never set before the approval is settled.
    @Column({ type: 'boolean', default: false })
    publishedToClient!: boolean;

    // Denormalized copy of counterpartyIds so the list can resolve names without a per-row query.
    // Source of truth stays in DiscountGrant / ApprovalRequest payload; null means company-wide.
    @Column({ type: 'simple-json', nullable: true })
    counterpartyIds!: string[] | null;

    // Search-only snapshot of names, so search can ILIKE this table without joining Counterparty.
    // Accepted staleness after renames; UI display names are always resolved live, never from here.
    @Column({ type: 'varchar', nullable: true })
    customerNamesForSearch!: string | null;
}
