import { AdminApiError, adminApi } from './client';
import {
    CreatePlanningModelDocument,
    PlanningModelDocument,
    PlanningModelKindsDocument,
    PlanningModelsDocument,
    SetPlanningModelActiveDocument,
    SetPlanningModelCompositionPolicyDocument,
    SetPlanningModelReserveAllowedDocument,
    UpdatePlanningModelDocument,
    type PlanningModelFieldsFragment,
    type PlanningModelKindsQuery,
} from './generated/graphql';

export type PlanningModel = PlanningModelFieldsFragment;
export type PlanningModelKind = PlanningModelKindsQuery['planningModelKinds'][number];
export type KindDimension = PlanningModelKind['dimensions'][number];

export const MODEL_PAGE = 200;

export async function fetchPlanningModels(
    options: { kindCode?: string; active?: boolean } = {},
): Promise<PlanningModel[]> {
    const data = await adminApi(PlanningModelsDocument, {
        options: { take: MODEL_PAGE, skip: 0, ...options },
    });
    return data.planningModels.items;
}

export async function fetchPlanningModel(id: string): Promise<PlanningModel | null> {
    try {
        return (await adminApi(PlanningModelDocument, { id })).planningModel;
    } catch (e) {
        if (e instanceof AdminApiError && e.code === 'ENTITY_NOT_FOUND') return null;
        throw e;
    }
}

export async function fetchModelKinds(): Promise<PlanningModelKind[]> {
    return (await adminApi(PlanningModelKindsDocument)).planningModelKinds;
}

export async function createPlanningModel(
    name: string,
    kindCode: string,
    dimensions: { dimension: string; required: boolean }[],
): Promise<PlanningModel> {
    const data = await adminApi(CreatePlanningModelDocument, {
        input: { name, kindCode, dimensions },
    });
    return data.createPlanningModel;
}

export async function renamePlanningModel(id: string, name: string): Promise<PlanningModel> {
    return (await adminApi(UpdatePlanningModelDocument, { id, name })).updatePlanningModel;
}

export async function setPlanningModelActive(id: string, active: boolean): Promise<PlanningModel> {
    return (await adminApi(SetPlanningModelActiveDocument, { id, active })).setPlanningModelActive;
}

export async function setPlanningModelCompositionPolicy(
    id: string,
    policy: string,
): Promise<PlanningModel> {
    return (await adminApi(SetPlanningModelCompositionPolicyDocument, { id, policy }))
        .setPlanningModelCompositionPolicy;
}

export async function setPlanningModelReserveAllowed(
    id: string,
    reserveAllowed: boolean,
): Promise<PlanningModel> {
    return (await adminApi(SetPlanningModelReserveAllowedDocument, { id, reserveAllowed }))
        .setPlanningModelReserveAllowed;
}
