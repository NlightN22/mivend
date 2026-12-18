import { DeepPartial } from '@vendure/common/lib/shared-types';
import { UuidEntity, type ProductRuleFilter } from 'shared';
import { Check, Column, Entity, Index } from 'typeorm';

// A bounded product filter valid on [validFrom, validTo); a change closes it and opens a new row.
@Entity()
@Check(
    'CHK_territory_product_rule_scope_pin',
    `("productScopeUuid" IS NULL) = ("scopeVersion" IS NULL)`,
)
@Index('IDX_territory_product_rule_territory', ['territoryId'])
@Index('IDX_territory_product_rule_scope', ['productScopeUuid'], {
    where: `"productScopeUuid" IS NOT NULL`,
})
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

    // A pinned rule takes its rows from this published scope version and keeps an empty filter.
    @Column({ type: 'uuid', nullable: true })
    productScopeUuid!: string | null;

    @Column({ type: 'int', nullable: true })
    scopeVersion!: number | null;
}
