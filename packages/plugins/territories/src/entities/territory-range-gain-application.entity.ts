import { DeepPartial } from '@vendure/common/lib/shared-types';
import { UuidEntity } from 'shared';
import { Column, Entity, Index } from 'typeorm';

// Someone added to a saved range the products its rules gained; the change journal says who.
@Entity()
@Index('IDX_territory_range_gain_application_territory', ['territoryId'])
export class TerritoryRangeGainApplication extends UuidEntity {
    constructor(input?: DeepPartial<TerritoryRangeGainApplication>) {
        super(input);
    }

    @Column({ type: 'int' })
    territoryId!: number;

    @Column({ type: 'date' })
    effectiveFrom!: string;

    @Column({ type: 'int' })
    productCount!: number;

    @Column({ type: 'int', array: true })
    productIds!: number[];
}
