import { DeepPartial } from '@vendure/common/lib/shared-types';
import { UuidEntity } from 'shared';
import { Check, Column, Entity, Index } from 'typeorm';

import { PARTNER_LIFECYCLE_STATES, type PartnerLifecycleFacts } from '../lifecycle-states';

const LIST = PARTNER_LIFECYCLE_STATES.map(s => `'${s}'`).join(', ');

// Append-only history of state changes; every row names the method version that judged it.
@Entity()
@Check('CHK_partner_lifecycle_transition_to', `"toState" IN (${LIST})`)
@Index('IDX_partner_lifecycle_transition_partner', ['partnerId', 'transitionDate'])
export class PartnerLifecycleTransition extends UuidEntity {
    constructor(input?: DeepPartial<PartnerLifecycleTransition>) {
        super(input);
    }

    @Column({ type: 'int' })
    partnerId!: number;

    @Column({ type: 'varchar', nullable: true })
    fromState!: string | null;

    @Column({ type: 'varchar' })
    toState!: string;

    @Column({ type: 'date' })
    transitionDate!: string;

    @Column({ type: 'int' })
    methodId!: number;

    @Column({ type: 'jsonb' })
    facts!: PartnerLifecycleFacts;
}
