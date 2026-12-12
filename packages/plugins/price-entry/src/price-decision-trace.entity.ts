import { DeepPartial } from '@vendure/common/lib/shared-types';
import { UuidEntity } from 'shared';
import { Column, Entity, Index } from 'typeorm';

import type { TraceCandidate } from './price-trace';

// Written once when an order is confirmed and never updated: a later change of a rule leaves it as it was.
@Entity('price_decision_trace')
@Index('IDX_price_decision_trace_key', ['orderUuid', 'orderVersion', 'orderLineId'], {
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

    // Fingerprint of the priced content (lines, quantities, prices, customer, contract): a re-confirmation of a changed order is a new version.
    @Column({ type: 'varchar', length: 64 })
    orderVersion!: string;

    @Column({ type: 'int' })
    orderLineId!: number;

    // ladder | grant | promo | setup | manual, or none when no rule applied.
    @Column({ type: 'varchar' })
    kind!: string;

    @Column({ type: 'varchar', nullable: true })
    ruleId!: string | null;

    @Column({ type: 'varchar', length: 64, nullable: true })
    ruleVersion!: string | null;

    @Column({ type: 'varchar', nullable: true })
    priceTypeCode!: string | null;

    @Column({ type: 'int' })
    basePrice!: number;

    @Column({ type: 'double precision', nullable: true })
    percent!: number | null;

    @Column({ type: 'int' })
    unitPrice!: number;

    @Column({ type: 'int' })
    quantity!: number;

    // Signed, base price minus unit price: negative is a markup.
    @Column({ type: 'int' })
    unitAmount!: number;

    @Column({ type: 'jsonb' })
    candidates!: TraceCandidate[];

    @Column({ type: 'boolean', default: false })
    candidatesTruncated!: boolean;
}
