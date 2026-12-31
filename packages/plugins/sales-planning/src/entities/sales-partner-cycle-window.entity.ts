import { DeepPartial } from '@vendure/common/lib/shared-types';
import { UuidEntity } from 'shared';
import { Column, Entity, Index } from 'typeorm';

import { bigintNumber } from './bigint-number.transformer';

export const CYCLE_METHODS = ['expected', 'even', 'history'] as const;
export type CycleMethod = (typeof CYCLE_METHODS)[number];

// One target for a run of whole months of one partner in one territory and KPI; the monthly lines take their amounts from its spread.
@Entity()
@Index('IDX_cycle_window_scope', ['territoryId', 'partnerUuid', 'metric'])
export class SalesPartnerCycleWindow extends UuidEntity {
    constructor(input?: DeepPartial<SalesPartnerCycleWindow>) {
        super(input);
    }

    @Column({ type: 'int' })
    territoryId!: number;

    @Column({ type: 'uuid' })
    partnerUuid!: string;

    @Column({ type: 'varchar' })
    metric!: string;

    @Column({ type: 'date' })
    startMonth!: string;

    @Column({ type: 'date' })
    endMonth!: string;

    @Column({ type: 'bigint', transformer: bigintNumber })
    target!: number;

    @Column({ type: 'varchar' })
    method!: CycleMethod;

    @Column({ type: 'date', nullable: true })
    expectedMonth!: string | null;

    @Column({ type: 'varchar' })
    createdByAdministratorId!: string;
}
