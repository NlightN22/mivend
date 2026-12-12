import { DeepPartial } from '@vendure/common/lib/shared-types';
import { UuidEntity } from 'shared';
import { Column, Entity, Index } from 'typeorm';

// Who, where or what a commercial rule applies to; the tree lives in scope_group and scope_criterion.
@Entity('applicability_scope')
@Index('IDX_applicability_scope_owner', ['ownerType', 'ownerUuid', 'purpose'], { unique: true })
export class ApplicabilityScope extends UuidEntity {
    constructor(input?: DeepPartial<ApplicabilityScope>) {
        super(input);
    }

    @Column({ type: 'varchar' })
    ownerType!: string;

    @Column({ type: 'uuid' })
    ownerUuid!: string;

    @Column({ type: 'varchar', default: 'main' })
    purpose!: string;

    @Column({ type: 'varchar' })
    subjectType!: string;

    @Column({ type: 'varchar', default: 'dynamic' })
    mode!: string;

    @Column({ type: 'timestamp', nullable: true })
    frozenAt!: Date | null;

    @Column({ type: 'int', nullable: true })
    frozenFromVersion!: number | null;

    // Bumped on every change of the tree or the mode.
    @Column({ type: 'int', default: 1 })
    version!: number;

    @Column({ type: 'int', nullable: true })
    createdByUserId!: number | null;
}
