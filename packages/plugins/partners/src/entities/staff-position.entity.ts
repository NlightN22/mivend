import { DeepPartial } from '@vendure/common/lib/shared-types';
import { UuidEntity } from 'shared';
import { Column, Entity, Index } from 'typeorm';

// A unique position (ADR-003); administratorId is its current holder (null: vacancy), kept in step with StaffPositionHolder.
@Entity()
@Index('IDX_staff_position_holder', ['administratorId'], {
    unique: true,
    where: '"administratorId" IS NOT NULL',
})
@Index('IDX_staff_position_head', ['headAdministratorId'])
export class StaffPosition extends UuidEntity {
    constructor(input?: DeepPartial<StaffPosition>) {
        super(input);
    }

    @Column({ type: 'varchar' })
    name!: string;

    @Column({ type: 'varchar', nullable: true })
    administratorId!: string | null;

    // The head the position reports to; it sees the position and its vacancy. Null: whole-company scope only.
    @Column({ type: 'varchar', nullable: true })
    headAdministratorId!: string | null;
}
