import { DeepPartial } from '@vendure/common/lib/shared-types';
import { UuidEntity } from 'shared';
import { Column, Entity, Index } from 'typeorm';

import type { TerritoryStatus } from '../types';

// The channel never changes after creation: members copy it to keep one current territory per channel.
@Entity()
@Index('IDX_territory_code', ['code'], { unique: true })
@Index('IDX_territory_department', ['departmentErpId'])
export class Territory extends UuidEntity {
    constructor(input?: DeepPartial<Territory>) {
        super(input);
    }

    @Column({ type: 'varchar' })
    code!: string;

    @Column({ type: 'varchar' })
    name!: string;

    @Column({ type: 'varchar' })
    departmentErpId!: string;

    @Column({ type: 'varchar' })
    channel!: string;

    @Column({ type: 'varchar', default: 'active' })
    status!: TerritoryStatus;
}
