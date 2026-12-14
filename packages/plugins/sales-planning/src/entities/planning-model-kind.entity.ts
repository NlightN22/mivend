import { DeepPartial } from '@vendure/common/lib/shared-types';
import { UuidEntity } from 'shared';
import { Column, Entity, Index } from 'typeorm';

// A reference row: the kinds of planning model (financial, territory, partner, distribution) are data, not an enum.
@Entity()
@Index('IDX_planning_model_kind_code', ['code'], { unique: true })
export class PlanningModelKind extends UuidEntity {
    constructor(input?: DeepPartial<PlanningModelKind>) {
        super(input);
    }

    @Column({ type: 'varchar' })
    code!: string;

    @Column({ type: 'varchar' })
    name!: string;

    @Column({ type: 'int' })
    sortOrder!: number;

    // The policy a new model of this kind starts with.
    @Column({ type: 'varchar', default: 'FIXED' })
    defaultCompositionPolicy!: string;
}
