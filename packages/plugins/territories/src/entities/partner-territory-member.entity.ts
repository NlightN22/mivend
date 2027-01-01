import { DeepPartial } from '@vendure/common/lib/shared-types';
import { Partner } from '@mivend/plugin-partners';
import { UuidEntity } from 'shared';
import { Column, Entity, Index, JoinColumn, ManyToOne } from 'typeorm';

import { SalesChannel } from './sales-channel.entity';
import { Territory } from './territory.entity';

import type { TerritoryType } from '../types';

// Valid on [validFrom, validTo); validTo null = open. One open primary member per partner and channel until the
// data step creates the per-partner index (docs/territories.md).
@Entity()
@Index('IDX_partner_territory_member_open', ['partnerId', 'channelId'], {
    unique: true,
    where: `"validTo" IS NULL AND "kind" = 'primary'`,
})
@Index('IDX_partner_territory_member_start', ['territoryId', 'partnerId', 'validFrom'], {
    unique: true,
})
@Index('IDX_partner_territory_member_partner_channel', ['partnerId', 'channelId'])
@Index('IDX_partner_territory_member_territory', ['territoryId'])
export class PartnerTerritoryMember extends UuidEntity {
    constructor(input?: DeepPartial<PartnerTerritoryMember>) {
        super(input);
    }

    @Column({ type: 'int' })
    partnerId!: number;

    @ManyToOne(() => Partner, { nullable: false })
    @JoinColumn({ name: 'partnerId' })
    partner?: Partner;

    @Column({ type: 'int' })
    territoryId!: number;

    @ManyToOne(() => Territory, { nullable: false })
    @JoinColumn({ name: 'territoryId' })
    territory?: Territory;

    @Column({ type: 'int' })
    channelId!: number;

    @ManyToOne(() => SalesChannel, { nullable: false })
    @JoinColumn({ name: 'channelId' })
    salesChannel?: SalesChannel;

    // Copied from the territory type; only primary members are unique per partner.
    @Column({ type: 'varchar', default: 'primary' })
    kind!: TerritoryType;

    @Column({ type: 'date' })
    validFrom!: string;

    @Column({ type: 'date', nullable: true })
    validTo!: string | null;
}
