import { DeepPartial } from '@vendure/common/lib/shared-types';
import { UuidEntity, type ProductRuleFilter } from 'shared';
import { Column, Entity, Index } from 'typeorm';

// A product filter of a channel's controlled range, valid on [validFrom, validTo); a change closes it and opens a new row.
@Entity()
@Index('IDX_territory_product_control_rule_channel', ['channelId'])
export class TerritoryProductControlRule extends UuidEntity {
    constructor(input?: DeepPartial<TerritoryProductControlRule>) {
        super(input);
    }

    @Column({ type: 'int' })
    channelId!: number;

    @Column({ type: 'boolean', default: false })
    exclude!: boolean;

    @Column({ type: 'date' })
    validFrom!: string;

    @Column({ type: 'date', nullable: true })
    validTo!: string | null;

    @Column({ type: 'jsonb' })
    filter!: ProductRuleFilter;
}
