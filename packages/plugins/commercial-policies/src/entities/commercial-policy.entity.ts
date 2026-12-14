import { DeepPartial } from '@vendure/common/lib/shared-types';
import { UuidEntity } from 'shared';
import { Column, Entity, Index } from 'typeorm';

import type { PolicyKind } from '../types';

@Entity('commercial_policy')
@Index('IDX_commercial_policy_number', ['number'], { unique: true })
@Index('IDX_commercial_policy_kind', ['kind'])
export class CommercialPolicy extends UuidEntity {
    constructor(input?: DeepPartial<CommercialPolicy>) {
        super(input);
    }

    @Column({ type: 'varchar' })
    number!: string;

    @Column({ type: 'varchar' })
    kind!: PolicyKind;

    @Column({ type: 'int', nullable: true })
    createdByUserId!: number | null;
}
