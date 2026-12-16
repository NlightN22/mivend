import { DeepPartial } from '@vendure/common/lib/shared-types';
import { VendureEntity } from '@vendure/core';
import { Column, Entity, Index } from 'typeorm';

// Derived cache of the sales ranking, one row per channel, shared by every server process.
@Entity()
export class PopularRanking extends VendureEntity {
    constructor(input?: DeepPartial<PopularRanking>) {
        super(input);
    }

    @Index({ unique: true })
    @Column({ type: 'int' })
    channelId!: number;

    @Column({ type: 'jsonb' })
    productIds!: number[];

    @Column({ type: 'timestamptz' })
    computedAt!: Date;
}
