import { DeepPartial } from '@vendure/common/lib/shared-types';
import { UuidEntity } from 'shared';
import { Check, Column, Entity, Index } from 'typeorm';

import { PARTNER_LIFECYCLE_STATES, type PartnerLifecycleFacts } from '../lifecycle-states';

const LIST = PARTNER_LIFECYCLE_STATES.map(s => `'${s}'`).join(', ');

// The current computed state, one row per partner; it is derived and rebuilt by the refresh, never edited.
@Entity()
@Check('CHK_partner_lifecycle_state_state', `"state" IN (${LIST})`)
@Index('IDX_partner_lifecycle_state_partner', ['partnerId'], { unique: true })
@Index('IDX_partner_lifecycle_state_state', ['state'])
export class PartnerLifecycleState extends UuidEntity {
    constructor(input?: DeepPartial<PartnerLifecycleState>) {
        super(input);
    }

    @Column({ type: 'int' })
    partnerId!: number;

    @Column({ type: 'varchar' })
    state!: string;

    @Column({ type: 'date' })
    since!: string;

    @Column({ type: 'int' })
    methodId!: number;

    @Column({ type: 'timestamp' })
    computedAt!: Date;

    @Column({ type: 'jsonb' })
    facts!: PartnerLifecycleFacts;
}
