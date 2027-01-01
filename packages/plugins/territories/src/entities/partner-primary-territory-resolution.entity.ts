import { DeepPartial } from '@vendure/common/lib/shared-types';
import { UuidEntity } from 'shared';
import { Column, Entity, Index } from 'typeorm';

// One row per partner the dual-segment data step resolved: which primary territory stayed, which membership was closed and why.
@Entity()
@Index('IDX_partner_primary_territory_resolution_run', ['runId', 'partnerId'], { unique: true })
@Index('IDX_partner_primary_territory_resolution_partner', ['partnerId'])
export class PartnerPrimaryTerritoryResolution extends UuidEntity {
    constructor(input?: DeepPartial<PartnerPrimaryTerritoryResolution>) {
        super(input);
    }

    @Column({ type: 'uuid' })
    runId!: string;

    @Column({ type: 'date' })
    runDate!: string;

    @Column({ type: 'varchar', nullable: true })
    actorAdministratorId!: string | null;

    @Column({ type: 'int' })
    partnerId!: number;

    @Column({ type: 'int' })
    keptTerritoryId!: number;

    @Column({ type: 'int' })
    closedTerritoryId!: number;

    @Column({ type: 'int' })
    closedMemberId!: number;

    // 1 owner, 2 counterparty managers by turnover, 3 counterparty group, 4 default segment.
    @Column({ type: 'smallint' })
    rule!: number;

    @Column({ type: 'boolean', default: false })
    degraded!: boolean;

    @Column({ type: 'int' })
    openPrimariesBefore!: number;

    @Column({ type: 'int' })
    openPrimariesAfter!: number;
}
