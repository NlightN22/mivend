import { DeepPartial } from '@vendure/common/lib/shared-types';
import { UuidEntity } from 'shared';
import { Column, Entity, Index } from 'typeorm';

import type { ViolationStatus, ViolationType } from '../product/violation-rules';

// Derived by the detection run, never edited by hand; one open row per dedupe key.
@Entity()
@Index('IDX_territory_product_violation_open', ['dedupeKey'], {
    unique: true,
    where: `"status" = 'open'`,
})
@Index('IDX_territory_product_violation_status', ['status', 'detectedAt'])
@Index('IDX_territory_product_violation_territory', ['territoryId'])
export class TerritoryProductViolation extends UuidEntity {
    constructor(input?: DeepPartial<TerritoryProductViolation>) {
        super(input);
    }

    @Column({ type: 'varchar' })
    type!: ViolationType;

    @Column({ type: 'int' })
    territoryId!: number;

    @Column({ type: 'int', nullable: true })
    otherTerritoryId!: number | null;

    @Column({ type: 'int', nullable: true })
    counterpartyId!: number | null;

    @Column({ type: 'int' })
    productCount!: number;

    @Column({ type: 'varchar' })
    dedupeKey!: string;

    @Column({ type: 'varchar', default: 'open' })
    status!: ViolationStatus;

    @Column({ type: 'timestamp' })
    detectedAt!: Date;

    @Column({ type: 'timestamp', nullable: true })
    resolvedAt!: Date | null;
}
