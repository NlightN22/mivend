import { DeepPartial } from '@vendure/common/lib/shared-types';
import { UuidEntity } from 'shared';
import { Column, Entity, Index } from 'typeorm';

// Valid on [validFrom, validTo); one open record per territory. The manager is an administrator id.
@Entity()
@Index('IDX_territory_assignee_open', ['territoryId'], {
    unique: true,
    where: '"validTo" IS NULL',
})
@Index('IDX_territory_assignee_start', ['territoryId', 'validFrom'], { unique: true })
@Index('IDX_territory_assignee_admin', ['administratorId'])
export class TerritoryAssignee extends UuidEntity {
    constructor(input?: DeepPartial<TerritoryAssignee>) {
        super(input);
    }

    @Column({ type: 'int' })
    territoryId!: number;

    @Column({ type: 'varchar' })
    administratorId!: string;

    @Column({ type: 'date' })
    validFrom!: string;

    @Column({ type: 'date', nullable: true })
    validTo!: string | null;
}
