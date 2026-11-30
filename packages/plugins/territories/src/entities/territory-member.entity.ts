import { DeepPartial } from '@vendure/common/lib/shared-types';
import { UuidEntity } from 'shared';
import { Column, Entity, Index, JoinColumn, ManyToOne } from 'typeorm';

import { SalesChannel } from './sales-channel.entity';

// Valid on [validFrom, validTo); validTo null = open. The counterparty is an ERP master, so it is referenced by its id.
@Entity()
@Index('IDX_territory_member_open', ['counterpartyId', 'channelId'], {
    unique: true,
    where: '"validTo" IS NULL',
})
@Index('IDX_territory_member_start', ['territoryId', 'counterpartyId', 'validFrom'], {
    unique: true,
})
@Index('IDX_territory_member_counterparty_channel', ['counterpartyId', 'channelId'])
@Index('IDX_territory_member_territory', ['territoryId'])
export class TerritoryMember extends UuidEntity {
    constructor(input?: DeepPartial<TerritoryMember>) {
        super(input);
    }

    @Column({ type: 'int' })
    territoryId!: number;

    @Column({ type: 'int' })
    counterpartyId!: number;

    @Column({ type: 'int' })
    channelId!: number;

    @ManyToOne(() => SalesChannel, { nullable: false })
    @JoinColumn({ name: 'channelId' })
    salesChannel?: SalesChannel;

    @Column({ type: 'date' })
    validFrom!: string;

    @Column({ type: 'date', nullable: true })
    validTo!: string | null;
}
