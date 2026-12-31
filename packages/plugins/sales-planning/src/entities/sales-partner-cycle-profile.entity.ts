import { DeepPartial } from '@vendure/common/lib/shared-types';
import { VendureEntity } from '@vendure/core';
import { Column, Entity, Index } from 'typeorm';

// Planning attributes of a partner: how often it orders (months) and whether it buys by tender.
@Entity()
@Index('IDX_cycle_profile_partner', ['partnerUuid'], { unique: true })
export class SalesPartnerCycleProfile extends VendureEntity {
    constructor(input?: DeepPartial<SalesPartnerCycleProfile>) {
        super(input);
    }

    @Column({ type: 'uuid' })
    partnerUuid!: string;

    @Column({ type: 'int', nullable: true })
    orderCycleMonths!: number | null;

    @Column({ type: 'boolean', default: false })
    tenderDriven!: boolean;
}
