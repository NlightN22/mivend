import { DeepPartial } from '@vendure/common/lib/shared-types';
import { UuidEntity } from 'shared';
import { Column, Entity } from 'typeorm';

// One row per committed backfill batch: who ran it, on which day, which partners got members.
@Entity()
export class PartnerTerritoryBackfillLog extends UuidEntity {
    constructor(input?: DeepPartial<PartnerTerritoryBackfillLog>) {
        super(input);
    }

    @Column({ type: 'date' })
    runDay!: string;

    @Column({ type: 'varchar', nullable: true })
    actorAdministratorId!: string | null;

    @Column({ type: 'int', array: true })
    partnerIds!: number[];

    @Column({ type: 'int' })
    memberCount!: number;
}
