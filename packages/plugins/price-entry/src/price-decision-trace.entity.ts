import { DeepPartial } from '@vendure/common/lib/shared-types';
import { UuidEntity } from 'shared';
import { Column, Entity, Index } from 'typeorm';

import type { TraceCandidate } from './price-trace';

// Written once per confirmation set and never updated: a later change of a rule leaves it as it was.
@Entity('price_decision_trace')
@Index('IDX_price_decision_trace_key', ['orderUuid', 'confirmationNo', 'orderLineId'], {
    unique: true,
})
export class PriceDecisionTrace extends UuidEntity {
    constructor(input?: DeepPartial<PriceDecisionTrace>) {
        super(input);
    }

    @Index('IDX_price_decision_trace_order')
    @Column({ type: 'int' })
    orderId!: number;

    @Column({ type: 'uuid' })
    orderUuid!: string;

    // 1, 2, ...: a new set is written only when the decision differs from the newest set of the order.
    @Column({ type: 'int' })
    confirmationNo!: number;

    // Hash of the decision: customer, contract and per line the winner, base, price and quantity.
    @Column({ type: 'varchar', length: 64 })
    orderHash!: string;

    @Column({ type: 'int' })
    orderLineId!: number;

    // ladder | grant | promo | setup | manual, or none when no rule applied.
    @Column({ type: 'varchar' })
    kind!: string;

    // The rule's ERP id, or the fixed code manual-price.
    @Column({ type: 'varchar', nullable: true })
    ruleId!: string | null;

    @Column({ type: 'varchar', length: 64, nullable: true })
    ruleVersion!: string | null;

    @Column({ type: 'varchar', nullable: true })
    setterErpId!: string | null;

    @Column({ type: 'varchar', nullable: true })
    priceTypeCode!: string | null;

    @Column({ type: 'int' })
    basePrice!: number;

    @Column({ type: 'double precision', nullable: true })
    percent!: number | null;

    // The price this pass computed; storedUnitPrice is what the line carried at that moment.
    @Column({ type: 'int' })
    unitPrice!: number;

    @Column({ type: 'int' })
    storedUnitPrice!: number;

    @Column({ type: 'int' })
    quantity!: number;

    // Signed, base price minus unit price: negative is a markup.
    @Column({ type: 'int' })
    unitAmount!: number;

    // The line's share of the order-level discount promotion, whole line, signed like unitAmount; 0 for manual prices.
    @Column({ type: 'int', default: 0 })
    orderDiscountShare!: number;

    @Column({ type: 'jsonb' })
    candidates!: TraceCandidate[];

    @Column({ type: 'boolean', default: false })
    candidatesTruncated!: boolean;
}
