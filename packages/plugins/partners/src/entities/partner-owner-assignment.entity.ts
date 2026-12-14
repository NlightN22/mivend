import { DeepPartial } from '@vendure/common/lib/shared-types';
import { UuidEntity } from 'shared';
import { Column, Entity, Exclusion, ForeignKey, Index } from 'typeorm';

import { Partner } from './partner.entity';
import { StaffPosition } from './staff-position.entity';

export const PARTNER_OWNER_EXCLUSION = 'EXC_partner_owner_assignment_overlap';

// The dated individual account owner of a partner; it overrides the territory owner on [validFrom, validTo).
@Entity()
@Exclusion(
    PARTNER_OWNER_EXCLUSION,
    `USING gist ("partnerId" WITH =, daterange("validFrom", "validTo") WITH &&)`,
)
@Index('IDX_partner_owner_assignment_open', ['partnerId'], {
    unique: true,
    where: '"validTo" IS NULL',
})
@Index('IDX_partner_owner_assignment_start', ['partnerId', 'validFrom'], { unique: true })
@Index('IDX_partner_owner_assignment_position', ['positionId'])
export class PartnerOwnerAssignment extends UuidEntity {
    constructor(input?: DeepPartial<PartnerOwnerAssignment>) {
        super(input);
    }

    @ForeignKey(() => Partner, { name: 'FK_partner_owner_assignment_partner' })
    @Column({ type: 'int' })
    partnerId!: number;

    @ForeignKey(() => StaffPosition, { name: 'FK_partner_owner_assignment_position' })
    @Column({ type: 'int' })
    positionId!: number;

    @Column({ type: 'date' })
    validFrom!: string;

    @Column({ type: 'date', nullable: true })
    validTo!: string | null;

    @Column({ type: 'varchar', nullable: true })
    createdByAdministratorId!: string | null;
}
