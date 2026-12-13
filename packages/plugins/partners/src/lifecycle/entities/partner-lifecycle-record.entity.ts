import { DeepPartial } from '@vendure/common/lib/shared-types';
import { UuidEntity } from 'shared';
import { Column, Entity, Index } from 'typeorm';

// What the manager says about a transition: the reason, what was or will be done and when to look again. Append-only.
@Entity()
@Index('IDX_partner_lifecycle_record_transition', ['transitionId', 'createdAt'])
@Index('IDX_partner_lifecycle_record_partner', ['partnerId'])
export class PartnerLifecycleRecord extends UuidEntity {
    constructor(input?: DeepPartial<PartnerLifecycleRecord>) {
        super(input);
    }

    @Column({ type: 'int' })
    partnerId!: number;

    @Column({ type: 'int' })
    transitionId!: number;

    @Column({ type: 'int' })
    reasonId!: number;

    @Column({ type: 'text', nullable: true })
    actionText!: string | null;

    @Column({ type: 'text', nullable: true })
    comment!: string | null;

    @Column({ type: 'date', nullable: true })
    followUpOn!: string | null;

    @Column({ type: 'varchar', nullable: true })
    authorAdministratorId!: string | null;
}
