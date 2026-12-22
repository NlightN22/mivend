import { DeepPartial } from '@vendure/common/lib/shared-types';
import { UuidEntity } from 'shared';
import { Column, Entity, Index } from 'typeorm';

// One registry entry (one approval) of an activity; the first is the activity's own, the others its extra mechanics.
@Entity('marketing_activity_mechanic')
export class MarketingActivityMechanic extends UuidEntity {
    constructor(input?: DeepPartial<MarketingActivityMechanic>) {
        super(input);
    }

    @Index('IDX_marketing_activity_mechanic_activity')
    @Column({ type: 'int' })
    activityId!: number;

    @Index('IDX_marketing_activity_mechanic_entry', { unique: true })
    @Column({ type: 'int' })
    registryEntryId!: number;

    @Column({ type: 'int' })
    position!: number;
}
