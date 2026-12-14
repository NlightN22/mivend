import { RequestContext, TransactionalConnection, UserInputError } from '@vendure/core';

import { PlanningModel } from '../entities/planning-model.entity';
import { PlanningModelKind } from '../entities/planning-model-kind.entity';
import type { FrozenKpi, PlanCompositionSnapshot } from '../types';
import { SYSTEM_MODEL_CODE } from './planning-model-seed';

export const PLAN_MODEL_KIND = 'territory';

export interface ChosenPlanModel {
    id: number;
    uuid: string;
    compositionPolicy: string;
}

// The model a new plan takes, with the policy it freezes: the chosen one (active, of the kind the plan builder supports) or the system model. The shared row lock keeps a deactivation from slipping in before the plan commits.
export async function modelForNewPlan(
    connection: TransactionalConnection,
    ctx: RequestContext,
    modelId: number | null | undefined,
): Promise<ChosenPlanModel | null> {
    const repo = connection.getRepository(ctx, PlanningModel);
    if (modelId === null || modelId === undefined) {
        const system = await repo.findOneBy({ code: SYSTEM_MODEL_CODE });
        return system ? chosen(system) : null;
    }
    const model = await repo.findOne({
        where: { id: modelId },
        lock: { mode: 'pessimistic_read' },
        loadEagerRelations: false,
    });
    if (!model) throw new UserInputError('Unknown planning model');
    if (!model.active) throw new UserInputError('The planning model is not active');
    const kind = await connection
        .getRepository(ctx, PlanningModelKind)
        .findOneBy({ id: model.kindId });
    if (kind?.code !== PLAN_MODEL_KIND)
        throw new UserInputError('Plans of this kind of model are not built yet');
    return chosen(model);
}

const chosen = (model: PlanningModel): ChosenPlanModel => ({
    id: Number(model.id),
    uuid: model.uuid,
    compositionPolicy: model.compositionPolicy,
});

export function compositionOf(
    model: ChosenPlanModel | null,
    kpis: Readonly<Record<string, FrozenKpi>>,
): PlanCompositionSnapshot {
    return {
        modelUuid: model?.uuid ?? null,
        policy: model?.compositionPolicy ?? 'FIXED',
        kpiVersions: Object.fromEntries(
            Object.entries(kpis).map(([code, kpi]) => [code, kpi.definitionVersion]),
        ),
    };
}
