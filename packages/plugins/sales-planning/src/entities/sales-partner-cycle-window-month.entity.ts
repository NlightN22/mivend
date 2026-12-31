import { DeepPartial } from '@vendure/common/lib/shared-types';
import { VendureEntity } from '@vendure/core';
import { Column, Entity, Index } from 'typeorm';

import { bigintNumber } from './bigint-number.transformer';

// The spread of a window; the unique index makes two windows over one month of a partner, territory and KPI impossible.
@Entity()
@Index('IDX_cycle_window_month_window', ['windowId'])
@Index('IDX_cycle_window_month_unique', ['territoryId', 'partnerUuid', 'metric', 'month'], {
    unique: true,
})
export class SalesPartnerCycleWindowMonth extends VendureEntity {
    constructor(input?: DeepPartial<SalesPartnerCycleWindowMonth>) {
        super(input);
    }

    @Column({ type: 'int' })
    windowId!: number;

    @Column({ type: 'int' })
    territoryId!: number;

    @Column({ type: 'uuid' })
    partnerUuid!: string;

    @Column({ type: 'varchar' })
    metric!: string;

    @Column({ type: 'date' })
    month!: string;

    @Column({ type: 'bigint', transformer: bigintNumber })
    amount!: number;
}
