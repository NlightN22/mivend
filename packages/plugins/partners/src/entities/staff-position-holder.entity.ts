import { DeepPartial } from '@vendure/common/lib/shared-types';
import { UuidEntity } from 'shared';
import { Column, Entity, Exclusion, ForeignKey, Index } from 'typeorm';

import { StaffPosition } from './staff-position.entity';

export const STAFF_POSITION_HOLDER_POSITION_EXCLUSION = 'EXC_staff_position_holder_position';
export const STAFF_POSITION_HOLDER_PERSON_EXCLUSION = 'EXC_staff_position_holder_person';

// The dated holder of a position on [validFrom, validTo); a position without a current record is a vacancy.
@Entity()
@Exclusion(
    STAFF_POSITION_HOLDER_POSITION_EXCLUSION,
    `USING gist ("positionId" WITH =, daterange("validFrom", "validTo") WITH &&)`,
)
@Exclusion(
    STAFF_POSITION_HOLDER_PERSON_EXCLUSION,
    `USING gist ("administratorId" WITH =, daterange("validFrom", "validTo") WITH &&)`,
)
@Index('IDX_staff_position_holder_open', ['positionId'], {
    unique: true,
    where: '"validTo" IS NULL',
})
@Index('IDX_staff_position_holder_start', ['positionId', 'validFrom'], { unique: true })
export class StaffPositionHolder extends UuidEntity {
    constructor(input?: DeepPartial<StaffPositionHolder>) {
        super(input);
    }

    @ForeignKey(() => StaffPosition, { name: 'FK_staff_position_holder_position' })
    @Column({ type: 'int' })
    positionId!: number;

    @Column({ type: 'varchar' })
    administratorId!: string;

    @Column({ type: 'date' })
    validFrom!: string;

    @Column({ type: 'date', nullable: true })
    validTo!: string | null;
}
