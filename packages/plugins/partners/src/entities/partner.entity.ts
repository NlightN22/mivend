import { DeepPartial } from '@vendure/common/lib/shared-types';
import { UuidEntity } from 'shared';
import { Column, Entity, Index } from 'typeorm';

// Legal requisites stay on the counterparty; the partner only groups counterparties under one commercial owner.
@Entity()
@Index('IDX_partner_number', ['number'], { unique: true })
@Index('IDX_partner_responsible', ['responsibleAdministratorId'])
export class Partner extends UuidEntity {
    constructor(input?: DeepPartial<Partner>) {
        super(input);
    }

    @Column({ type: 'varchar' })
    number!: string;

    @Column({ type: 'varchar' })
    name!: string;

    @Column({ type: 'varchar', nullable: true })
    responsibleAdministratorId!: string | null;

    @Column({ type: 'varchar', nullable: true })
    segment!: string | null;

    @Column({ type: 'varchar', nullable: true })
    relationshipType!: string | null;

    @Column({ type: 'varchar', nullable: true })
    defaultPriceType!: string | null;
}
