import { DeepPartial } from '@vendure/common/lib/shared-types';
import { UuidEntity } from 'shared';
import { Column, Entity, Index } from 'typeorm';

import type { ProductRuleFilter } from '../product/product-rule-types';

// A bounded product filter valid on [validFrom, validTo); a change closes it and opens a new row.
@Entity()
@Index('IDX_territory_product_rule_territory', ['territoryId'])
export class TerritoryProductRule extends UuidEntity {
    constructor(input?: DeepPartial<TerritoryProductRule>) {
        super(input);
    }

    @Column({ type: 'int' })
    territoryId!: number;

    @Column({ type: 'boolean', default: false })
    exclude!: boolean;

    @Column({ type: 'date' })
    validFrom!: string;

    @Column({ type: 'date', nullable: true })
    validTo!: string | null;

    @Column({ type: 'jsonb' })
    filter!: ProductRuleFilter;
}
