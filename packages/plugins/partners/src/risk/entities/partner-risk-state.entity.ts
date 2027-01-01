import { DeepPartial } from '@vendure/common/lib/shared-types';
import { UuidEntity } from 'shared';
import { Check, Column, Entity, Index } from 'typeorm';

// One row per partner that ever had a level written; a partner without a row is low.
@Entity()
@Check(
    'CHK_partner_risk_state_levels',
    `"calculatedLevel" IN ('low','medium','high') AND "effectiveLevel" IN ('low','medium','high') AND ("expertLevel" IS NULL OR "expertLevel" IN ('low','medium','high'))`,
)
@Check(
    'CHK_partner_risk_state_set_by',
    `"expertSetBy" IS NULL OR "expertSetBy" IN ('manager','security')`,
)
export class PartnerRiskState extends UuidEntity {
    constructor(input?: DeepPartial<PartnerRiskState>) {
        super(input);
    }

    @Index('IDX_partner_risk_state_partner', { unique: true })
    @Column({ type: 'int' })
    partnerId!: number;

    @Column({ type: 'varchar', default: 'low' })
    calculatedLevel!: string;

    @Column({ type: 'varchar', nullable: true })
    expertLevel!: string | null;

    @Index('IDX_partner_risk_state_until', { where: '"expertUntil" IS NOT NULL' })
    @Column({ type: 'date', nullable: true })
    expertUntil!: string | null;

    @Column({ type: 'varchar', nullable: true })
    expertSetBy!: string | null;

    @Column({ type: 'varchar', default: 'low' })
    effectiveLevel!: string;
}
