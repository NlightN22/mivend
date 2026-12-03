import { DeepPartial } from '@vendure/common/lib/shared-types';
import { UuidEntity } from 'shared';
import { Column, Entity, Index } from 'typeorm';

// A product territory took pairs (customer, product) it did not hold before; plans of the primary territories read it back.
@Entity()
@Index('IDX_territory_range_change_channel', ['channelId', 'createdAt'])
export class TerritoryRangeChange extends UuidEntity {
    constructor(input?: DeepPartial<TerritoryRangeChange>) {
        super(input);
    }

    @Column({ type: 'int' })
    territoryId!: number;

    @Column({ type: 'int' })
    channelId!: number;

    @Column({ type: 'date' })
    effectiveFrom!: string;

    @Column({ type: 'int' })
    pairs!: number;

    // The customers and products of the gained pairs; a change reads back only those, not later slices of the territory.
    @Column({ type: 'int', array: true })
    counterpartyIds!: number[];

    @Column({ type: 'int', array: true })
    productIds!: number[];
}
