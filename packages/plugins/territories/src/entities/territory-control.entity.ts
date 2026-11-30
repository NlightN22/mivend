import { DeepPartial } from '@vendure/common/lib/shared-types';
import { UuidEntity } from 'shared';
import { Column, Entity, Index } from 'typeorm';

// One pair the owner watches: counterparties of this ERP group need a territory in this channel.
@Entity()
@Index('IDX_territory_control_pair', ['groupErpId', 'channelId'], { unique: true })
export class TerritoryControl extends UuidEntity {
    constructor(input?: DeepPartial<TerritoryControl>) {
        super(input);
    }

    @Column({ type: 'varchar' })
    groupErpId!: string;

    @Column({ type: 'int' })
    channelId!: number;
}
