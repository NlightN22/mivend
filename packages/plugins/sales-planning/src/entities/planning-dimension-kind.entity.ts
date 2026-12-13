import { DeepPartial } from '@vendure/common/lib/shared-types';
import { UuidEntity } from 'shared';
import { Column, Entity, Index } from 'typeorm';

// A reference row: the typed dimensions a target cell can be keyed by. The period dimension (month) is flagged.
@Entity()
@Index('IDX_planning_dimension_kind_code', ['code'], { unique: true })
export class PlanningDimensionKind extends UuidEntity {
    constructor(input?: DeepPartial<PlanningDimensionKind>) {
        super(input);
    }

    @Column({ type: 'varchar' })
    code!: string;

    @Column({ type: 'varchar' })
    name!: string;

    @Column({ type: 'boolean', default: false })
    isPeriod!: boolean;

    @Column({ type: 'int' })
    sortOrder!: number;
}
