import { DeepPartial } from '@vendure/common/lib/shared-types';
import { UuidEntity } from 'shared';
import { Check, Column, Entity, Index } from 'typeorm';

// A stop flag set by one level; removal keeps the row, so the history is append-only.
@Entity()
@Check('CHK_partner_block_level', `"level" IN ('manager','head','security')`)
@Index('IDX_partner_block_number', ['number'], { unique: true })
@Index('IDX_partner_block_active', ['partnerId'], { where: '"removedAt" IS NULL' })
export class PartnerBlock extends UuidEntity {
    constructor(input?: DeepPartial<PartnerBlock>) {
        super(input);
    }

    @Column({ type: 'varchar' })
    number!: string;

    @Column({ type: 'int' })
    partnerId!: number;

    @Column({ type: 'varchar' })
    level!: string;

    @Column({ type: 'varchar' })
    setByAdministratorId!: string;

    @Column({ type: 'timestamptz' })
    setAt!: Date;

    @Column({ type: 'text' })
    reason!: string;

    @Column({ type: 'varchar', nullable: true })
    removedByAdministratorId!: string | null;

    @Column({ type: 'varchar', nullable: true })
    removedByLevel!: string | null;

    @Column({ type: 'timestamptz', nullable: true })
    removedAt!: Date | null;

    @Column({ type: 'text', nullable: true })
    removalReason!: string | null;
}
