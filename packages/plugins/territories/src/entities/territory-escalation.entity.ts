import { DeepPartial } from '@vendure/common/lib/shared-types';
import { UuidEntity } from 'shared';
import { Column, Entity, Index } from 'typeorm';

// One row per counterparty, channel, level and episode (the day it was left without a territory): the notice is sent once.
@Entity()
@Index('IDX_territory_escalation_episode', ['counterpartyId', 'channelId', 'level', 'sinceDay'], {
    unique: true,
})
export class TerritoryEscalation extends UuidEntity {
    constructor(input?: DeepPartial<TerritoryEscalation>) {
        super(input);
    }

    @Column({ type: 'int' })
    counterpartyId!: number;

    @Column({ type: 'int' })
    channelId!: number;

    @Column({ type: 'int' })
    level!: number;

    @Column({ type: 'date' })
    sinceDay!: string;
}
