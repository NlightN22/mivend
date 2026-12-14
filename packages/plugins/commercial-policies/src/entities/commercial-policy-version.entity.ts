import { DeepPartial } from '@vendure/common/lib/shared-types';
import { UuidEntity } from 'shared';
import { Column, Entity, Index } from 'typeorm';

import type { PolicyRules, PolicyScope, PolicyStatus } from '../types';

// A published or retired row is never edited; a change is a new version.
@Entity('commercial_policy_version')
@Index('IDX_commercial_policy_version_number', ['policyId', 'version'], { unique: true })
@Index('IDX_commercial_policy_version_draft', ['policyId'], {
    unique: true,
    where: `"status" = 'draft'`,
})
@Index('IDX_commercial_policy_version_published', ['policyId'], {
    unique: true,
    where: `"status" = 'published'`,
})
@Index('IDX_commercial_policy_version_status', ['status', 'validTo'])
export class CommercialPolicyVersion extends UuidEntity {
    constructor(input?: DeepPartial<CommercialPolicyVersion>) {
        super(input);
    }

    @Column({ type: 'int' })
    policyId!: number;

    @Column({ type: 'int' })
    version!: number;

    // Optimistic lock of draft edits.
    @Column({ type: 'int', default: 1 })
    revision!: number;

    @Column({ type: 'varchar', default: 'draft' })
    status!: PolicyStatus;

    @Column({ type: 'varchar' })
    name!: string;

    @Column({ type: 'date' })
    validFrom!: string;

    @Column({ type: 'date' })
    validTo!: string;

    // Among applicable compatibility policies the highest precedence wins.
    @Column({ type: 'int', default: 0 })
    precedence!: number;

    @Column({ type: 'jsonb' })
    scope!: PolicyScope;

    @Column({ type: 'jsonb' })
    rules!: PolicyRules;

    @Column({ type: 'timestamp', nullable: true })
    publishedAt!: Date | null;

    @Column({ type: 'int', nullable: true })
    publishedByUserId!: number | null;

    @Column({ type: 'timestamp', nullable: true })
    retiredAt!: Date | null;

    @Column({ type: 'int', nullable: true })
    retiredByUserId!: number | null;
}
