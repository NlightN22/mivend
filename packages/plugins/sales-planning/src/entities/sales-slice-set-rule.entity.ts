import { DeepPartial } from '@vendure/common/lib/shared-types';
import { UuidEntity, type ProductRuleFilter } from 'shared';
import { Column, Entity, Index } from 'typeorm';

// A dated product rule of a product slice set; a change closes it and opens a new one. validTo is exclusive.
@Entity()
@Index('IDX_sales_slice_set_rule_set', ['setId'])
export class SalesSliceSetRule extends UuidEntity {
    constructor(input?: DeepPartial<SalesSliceSetRule>) {
        super(input);
    }

    @Column({ type: 'int' })
    setId!: number;

    @Column({ type: 'boolean' })
    exclude!: boolean;

    @Column({ type: 'date' })
    validFrom!: string;

    @Column({ type: 'date', nullable: true })
    validTo!: string | null;

    @Column({ type: 'jsonb' })
    filter!: ProductRuleFilter;
}
