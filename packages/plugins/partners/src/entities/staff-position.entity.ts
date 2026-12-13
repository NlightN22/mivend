import { DeepPartial } from '@vendure/common/lib/shared-types';
import { UuidEntity } from 'shared';
import { Column, Entity, Index } from 'typeorm';

// Minimum position for account ownership (#471 P3.3): one per holder; a null holder is a vacancy that keeps its assignments.
@Entity()
@Index('IDX_staff_position_holder', ['administratorId'], {
    unique: true,
    where: '"administratorId" IS NOT NULL',
})
export class StaffPosition extends UuidEntity {
    constructor(input?: DeepPartial<StaffPosition>) {
        super(input);
    }

    @Column({ type: 'varchar' })
    name!: string;

    @Column({ type: 'varchar', nullable: true })
    administratorId!: string | null;
}
