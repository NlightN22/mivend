import { DeepPartial } from '@vendure/common/lib/shared-types';
import { UuidEntity } from 'shared';
import { Column, Entity, Index, JoinColumn, ManyToOne } from 'typeorm';

import { SalesChannel } from './sales-channel.entity';

import type { TerritoryStatus, TerritoryType } from '../types';

// The channel never changes after creation: members copy it to keep one current territory per channel.
@Entity()
@Index('IDX_territory_department', ['departmentErpId'])
@Index('IDX_territory_channel', ['channelId'])
export class Territory extends UuidEntity {
    constructor(input?: DeepPartial<Territory>) {
        super(input);
    }

    @Column({ type: 'varchar' })
    name!: string;

    @Column({ type: 'varchar' })
    departmentErpId!: string;

    @Column({ type: 'int' })
    channelId!: number;

    @ManyToOne(() => SalesChannel, { nullable: false })
    @JoinColumn({ name: 'channelId' })
    salesChannel?: SalesChannel;

    // The territory head: the author and owner of its plans, the head line of every plan.
    @Column({ type: 'varchar' })
    headAdministratorId!: string;

    @Column({ type: 'varchar', default: 'active' })
    status!: TerritoryStatus;

    // Set at creation, never changed; members copy it as their kind.
    @Column({ type: 'varchar', default: 'primary' })
    type!: TerritoryType;
}
