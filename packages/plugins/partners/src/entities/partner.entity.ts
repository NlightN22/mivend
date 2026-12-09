import { DeepPartial } from '@vendure/common/lib/shared-types';
import { UuidEntity } from 'shared';
import { Check, Column, Entity, Index } from 'typeorm';

// Legal requisites stay on the counterparty; the partner only groups counterparties under one commercial owner.
@Entity()
@Check('CHK_partner_status', `"status" IN ('active', 'inactive')`)
@Index('IDX_partner_number', ['number'], { unique: true })
@Index('IDX_partner_responsible', ['responsibleAdministratorId'])
@Index('IDX_partner_review', ['reviewReason'], { where: '"reviewReason" IS NOT NULL' })
export class Partner extends UuidEntity {
    constructor(input?: DeepPartial<Partner>) {
        super(input);
    }

    @Column({ type: 'varchar' })
    number!: string;

    @Column({ type: 'varchar' })
    name!: string;

    @Column({ type: 'varchar', default: 'active' })
    status!: string;

    // Interim account owner until position assignments replace it.
    @Column({ type: 'varchar', nullable: true })
    responsibleAdministratorId!: string | null;

    // Managed text such as 'oversized'; cleared when staff resolve the review.
    @Column({ type: 'varchar', nullable: true })
    reviewReason!: string | null;

    @Column({ type: 'timestamp', nullable: true })
    reviewedAt!: Date | null;

    @Column({ type: 'varchar', nullable: true })
    reviewedById!: string | null;

    // Set when a merge retires this partner; its id keeps resolving to the survivor.
    @Column({ type: 'int', nullable: true })
    retiredIntoPartnerId!: number | null;
}
