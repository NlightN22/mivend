import { DeepPartial } from '@vendure/common/lib/shared-types';
import { UuidEntity } from 'shared';
import { Column, Entity, Index } from 'typeorm';

export const ERP_TRACE_KINDS = ['cancelled', 'restored'] as const;
export type ErpTraceKind = (typeof ERP_TRACE_KINDS)[number];

// What the ERP stream stated when it cancelled the order; never a reason, the stream carries none.
export interface ErpCancelFacts {
    statusCode: string;
    posted: boolean | null;
    cancelledLines: number;
    totalLines: number;
}

// One row per ERP reversal fact of an order: "cancelled by the ERP", then "restored by the ERP" (a note until dismissed).
@Entity()
@Index(['orderId', 'id'])
export class OrderErpTraceEntry extends UuidEntity {
    constructor(input?: DeepPartial<OrderErpTraceEntry>) {
        super(input);
    }

    @Column({ type: 'int' })
    orderId!: number;

    @Column({ type: 'varchar' })
    kind!: ErpTraceKind;

    @Column({ type: 'jsonb', nullable: true })
    facts!: ErpCancelFacts | { statusCode: string } | null;

    @Column({ type: 'timestamp' })
    occurredAt!: Date;

    @Column({ type: 'timestamp', nullable: true })
    dismissedAt!: Date | null;

    @Column({ type: 'int', nullable: true })
    dismissedByAdministratorId!: number | null;
}
