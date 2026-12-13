import { PlanningDimensionKind } from './planning-dimension-kind.entity';
import { PlanningModel } from './planning-model.entity';
import { PlanningModelDimension } from './planning-model-dimension.entity';
import { PlanningModelKind } from './planning-model-kind.entity';
import { PlanningModelKindDimension } from './planning-model-kind-dimension.entity';

export const PLANNING_MODEL_ENTITIES = [
    PlanningModel,
    PlanningModelDimension,
    PlanningModelKind,
    PlanningModelKindDimension,
    PlanningDimensionKind,
];
