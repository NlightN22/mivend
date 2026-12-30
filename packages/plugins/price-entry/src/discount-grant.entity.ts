import { DeepPartial } from '@vendure/common/lib/shared-types';
import { UuidEntity } from 'shared';
import { Column, Entity, Index, JoinTable, ManyToMany } from 'typeorm';
import { Counterparty } from '@mivend/plugin-counterparty';

export type DiscountGrantScopeType = 'all' | 'customer';

// scopeType 'all' = no counterparties attached (company-wide, legacy behavior).
// All counterparties of a 'customer' grant share one validTo; no per-customer expiry.
@Entity()
export class DiscountGrant extends UuidEntity {
    constructor(input?: DeepPartial<DiscountGrant>) {
        super(input);
    }

    // Flat per-instance sequence ('discount-grant'), taken when the request is filed and carried over from
    // its registry entry; not order-scoped, DiscountGrant has no orderId.
    @Index()
    @Column({ type: 'varchar' })
    number!: string;

    @Column({ type: 'varchar' })
    discountRuleId!: string;

    @Column({ type: 'varchar' })
    scopeType!: DiscountGrantScopeType;

    @Column({ type: 'timestamp' })
    validTo!: Date;

    @Column({ type: 'timestamp', nullable: true })
    frozenAt!: Date | null;

    @Column({ type: 'varchar' })
    sourceApprovalRequestId!: string;

    // Approved to sell under the floor price down to the grant's own price, for its counterparties until validTo.
    @Column({ type: 'boolean', default: false })
    allowsBelowFloor!: boolean;

    @ManyToMany(() => Counterparty)
    @JoinTable({ name: 'discount_grant_counterparty' })
    counterparties!: Counterparty[];
}
