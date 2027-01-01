import { DeepPartial } from '@vendure/common/lib/shared-types';
import { UuidEntity } from 'shared';
import { Column, Entity, Index } from 'typeorm';

// The decision-table rows of the risk level: duration limits of a raise and the calculation thresholds (data, not code).
@Entity()
export class PartnerRiskRule extends UuidEntity {
    constructor(input?: DeepPartial<PartnerRiskRule>) {
        super(input);
    }

    @Index('IDX_partner_risk_rule_key', { unique: true })
    @Column({ type: 'varchar' })
    ruleKey!: string;

    @Column({ type: 'numeric', precision: 10, scale: 2 })
    value!: string;
}
