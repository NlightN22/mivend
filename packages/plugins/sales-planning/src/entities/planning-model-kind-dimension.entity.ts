import { DeepPartial } from '@vendure/common/lib/shared-types';
import { UuidEntity } from 'shared';
import { Column, Entity, Index, JoinColumn, ManyToOne } from 'typeorm';

import { PlanningDimensionKind } from './planning-dimension-kind.entity';
import { PlanningModelKind } from './planning-model-kind.entity';

// Which dimensions a model of this kind may carry and which of them it must carry.
@Entity()
@Index('IDX_planning_model_kind_dimension_pair', ['kindId', 'dimensionKindId'], { unique: true })
export class PlanningModelKindDimension extends UuidEntity {
    constructor(input?: DeepPartial<PlanningModelKindDimension>) {
        super(input);
    }

    @Column({ type: 'int' })
    kindId!: number;

    @ManyToOne(() => PlanningModelKind, { nullable: false })
    @JoinColumn({ name: 'kindId' })
    kind?: PlanningModelKind;

    @Column({ type: 'int' })
    dimensionKindId!: number;

    @ManyToOne(() => PlanningDimensionKind, { nullable: false })
    @JoinColumn({ name: 'dimensionKindId' })
    dimensionKind?: PlanningDimensionKind;

    @Column({ type: 'boolean' })
    required!: boolean;
}
