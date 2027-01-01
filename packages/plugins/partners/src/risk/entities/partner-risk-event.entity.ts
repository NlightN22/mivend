import { DeepPartial } from '@vendure/common/lib/shared-types';
import { UuidEntity } from 'shared';
import { Column, Entity, Index } from 'typeorm';

export const RISK_EVENT_KINDS = ['calculated', 'raise', 'lower', 'expiry'] as const;

// Append-only history of every level change with its source, reason and actor.
@Entity()
@Index('IDX_partner_risk_event_partner', ['partnerId', 'id'])
export class PartnerRiskEvent extends UuidEntity {
    constructor(input?: DeepPartial<PartnerRiskEvent>) {
        super(input);
    }

    @Column({ type: 'int' })
    partnerId!: number;

    @Column({ type: 'varchar' })
    kind!: string;

    // 'calculation' | 'manager' | 'security' | 'schedule': who the change comes from.
    @Column({ type: 'varchar' })
    source!: string;

    @Column({ type: 'varchar' })
    fromLevel!: string;

    @Column({ type: 'varchar' })
    toLevel!: string;

    @Column({ type: 'date', nullable: true })
    until!: string | null;

    @Column({ type: 'text', nullable: true })
    reason!: string | null;

    @Column({ type: 'varchar', nullable: true })
    actorAdministratorId!: string | null;
}
