import { DeepPartial } from '@vendure/common/lib/shared-types';
import { UuidEntity } from 'shared';
import { Column, Entity, Index, JoinColumn, ManyToOne } from 'typeorm';

import { PlanningDimensionKind } from './planning-dimension-kind.entity';
import { PlanningModel } from './planning-model.entity';

// One key column of a model; position 0 is the period (month), the rest follow in key order.
@Entity()
@Index('IDX_planning_model_dimension_kind', ['modelId', 'dimensionKindId'], { unique: true })
@Index('IDX_planning_model_dimension_position', ['modelId', 'position'], { unique: true })
export class PlanningModelDimension extends UuidEntity {
    constructor(input?: DeepPartial<PlanningModelDimension>) {
        super(input);
    }

    @Column({ type: 'int' })
    modelId!: number;

    @ManyToOne(() => PlanningModel, { nullable: false })
    @JoinColumn({ name: 'modelId' })
    model?: PlanningModel;

    @Column({ type: 'int' })
    dimensionKindId!: number;

    @ManyToOne(() => PlanningDimensionKind, { nullable: false })
    @JoinColumn({ name: 'dimensionKindId' })
    dimensionKind?: PlanningDimensionKind;

    @Column({ type: 'int' })
    position!: number;

    @Column({ type: 'boolean' })
    required!: boolean;
}
