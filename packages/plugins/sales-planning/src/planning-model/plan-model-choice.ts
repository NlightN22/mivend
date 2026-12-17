import { RequestContext, TransactionalConnection, UserInputError } from '@vendure/core';

import { PlanningModel } from '../entities/planning-model.entity';
import { PlanningModelKind } from '../entities/planning-model-kind.entity';
import type { FrozenKpi, PlanCompositionSnapshot } from '../types';
import { COMPANY_MODEL_KIND } from '../company-plan-rules';
import { DISTRIBUTION_MODEL_KIND } from '../distribution-plan-rules';
import { SYSTEM_MODEL_CODE } from './planning-model-seed';

export const PLAN_MODEL_KIND = 'territory';

export interface ChosenPlanModel {
    kindCode: string;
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
        return system ? chosen(system, PLAN_MODEL_KIND) : null;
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
    if (
        kind?.code !== PLAN_MODEL_KIND &&
        kind?.code !== COMPANY_MODEL_KIND &&
        kind?.code !== DISTRIBUTION_MODEL_KIND
    )
        throw new UserInputError('Plans of this kind of model are not built yet');
    return chosen(model, kind.code);
}

// The kind of a model, for the checks that come before the plan is created; null when it does not exist.
export async function modelKindCode(
    connection: TransactionalConnection,
    ctx: RequestContext,
    modelId: number,
): Promise<string | null> {
    const model = await connection.getRepository(ctx, PlanningModel).findOneBy({ id: modelId });
    if (!model) return null;
    const kind = await connection
        .getRepository(ctx, PlanningModelKind)
        .findOneBy({ id: model.kindId });
    return kind?.code ?? null;
}

const chosen = (model: PlanningModel, kindCode: string): ChosenPlanModel => ({
    kindCode,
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
