import { DeepPartial } from '@vendure/common/lib/shared-types';
import { UuidEntity } from 'shared';
import { Column, Entity, Index, JoinColumn, ManyToOne } from 'typeorm';

import { PlanningModelKind } from './planning-model-kind.entity';

// The definition of a plan shape: its kind, period grain and key dimensions (PlanningModelDimension rows).
@Entity()
@Index('IDX_planning_model_code', ['code'], { unique: true })
export class PlanningModel extends UuidEntity {
    constructor(input?: DeepPartial<PlanningModel>) {
        super(input);
    }

    @Column({ type: 'varchar' })
    code!: string;

    @Column({ type: 'int' })
    kindId!: number;

    @ManyToOne(() => PlanningModelKind, { nullable: false })
    @JoinColumn({ name: 'kindId' })
    kind?: PlanningModelKind;

    @Column({ type: 'varchar' })
    name!: string;

    @Column({ type: 'varchar', default: 'month' })
    granularity!: string;

    @Column({ type: 'boolean', default: true })
    active!: boolean;

    // A stored reserve line may close an allocation that is not fully distributed.
    @Column({ type: 'boolean', default: false })
    reserveAllowed!: boolean;

    // Seeded by the platform: cannot be deactivated and is the model of every plan made before models existed.
    @Column({ type: 'boolean', default: false })
    system!: boolean;

    // FIXED, DYNAMIC or HYBRID (ADR-004): how the participant set of a plan of this model is composed.
    @Column({ type: 'varchar', default: 'FIXED' })
    compositionPolicy!: string;
}
