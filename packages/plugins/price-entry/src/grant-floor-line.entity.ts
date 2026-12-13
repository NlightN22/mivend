import { DeepPartial } from '@vendure/common/lib/shared-types';
import { UuidEntity } from 'shared';
import { Column, Entity, Index } from 'typeorm';

// A position the approvers allowed to sell under the floor, with the price they saw; written when the grant is applied, never recomputed.
@Entity()
@Index('IDX_grant_floor_line_grant_variant', ['discountGrantId', 'variantId'], { unique: true })
export class GrantFloorLine extends UuidEntity {
    constructor(input?: DeepPartial<GrantFloorLine>) {
        super(input);
    }

    @Column({ type: 'int' })
    discountGrantId!: number;

    @Column({ type: 'int' })
    variantId!: number;

    // Minor units; an order price at or above it is covered, one below it is not.
    @Column({ type: 'int' })
    approvedPrice!: number;
}
