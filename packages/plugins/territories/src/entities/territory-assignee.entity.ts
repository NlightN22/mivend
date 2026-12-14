import { DeepPartial } from '@vendure/common/lib/shared-types';
import { UuidEntity } from 'shared';
import { StaffPosition } from '@mivend/plugin-partners';
import { Column, Entity, ForeignKey, Index } from 'typeorm';

// Valid on [validFrom, validTo); one open record per territory. With a position, administratorId is its holder on the
// record's days (null: vacant), written by the position change; without one it is the person.
@Entity()
@Index('IDX_territory_assignee_open', ['territoryId'], {
    unique: true,
    where: '"validTo" IS NULL',
})
@Index('IDX_territory_assignee_start', ['territoryId', 'validFrom'], { unique: true })
@Index('IDX_territory_assignee_admin', ['administratorId'])
@Index('IDX_territory_assignee_position', ['positionId'])
export class TerritoryAssignee extends UuidEntity {
    constructor(input?: DeepPartial<TerritoryAssignee>) {
        super(input);
    }

    @Column({ type: 'int' })
    territoryId!: number;

    @Column({ type: 'varchar', nullable: true })
    administratorId!: string | null;

    @ForeignKey(() => StaffPosition, { name: 'FK_territory_assignee_position' })
    @Column({ type: 'int', nullable: true })
    positionId!: number | null;

    @Column({ type: 'date' })
    validFrom!: string;

    @Column({ type: 'date', nullable: true })
    validTo!: string | null;
}
