import { adminApi } from './client';
import {
    CheckDefinitionsDocument,
    CheckPoliciesDocument,
    ResetCheckPolicyOverrideDocument,
    SetCheckScheduleDocument,
    UpdateCheckPolicyDocument,
} from './generated/graphql';

export interface CheckDefinition {
    code: string;
    subjectType: string;
    stages: string[];
    description: string;
    defaultConsequence: string;
    allowedConsequences: string[];
    stageConsequences: Record<string, string[]> | null;
    stageDefaults: Record<string, string> | null;
    // A boolean for every stage, or a per-stage record where a missing stage is on.
    defaultEnabled: boolean | Record<string, boolean>;
}

export interface ScheduledCheckDefinition extends CheckDefinition {
    // Stage to the reason a schedule is refused there.
    scheduleRefusals: Record<string, ScheduleRefusal>;
}

export type ScheduleRefusal = 'hardControl' | 'warnNotAllowed';
export type ScheduleState = 'none' | 'notStarted' | 'warnOnly' | 'inForce';

export interface CheckPolicy {
    id: string;
    checkCode: string;
    stage: string;
    branchId: string | null;
    consequence: string;
    recipient: string | null;
    enabled: boolean;
}

export interface ScheduledCheckPolicy extends CheckPolicy {
    warnFrom: string | null;
    blockFrom: string | null;
    scheduleState: ScheduleState;
}

export async function fetchCheckDefinitions(): Promise<ScheduledCheckDefinition[]> {
    return (await adminApi(CheckDefinitionsDocument))
        .checkDefinitions as ScheduledCheckDefinition[];
}

export async function fetchCheckPolicies(): Promise<ScheduledCheckPolicy[]> {
    return (await adminApi(CheckPoliciesDocument)).checkPolicies as ScheduledCheckPolicy[];
}

export async function updateCheckPolicy(input: {
    checkCode: string;
    stage: string;
    branchId: string | null;
    consequence: string;
    recipient: string | null;
    enabled: boolean;
}): Promise<CheckPolicy> {
    return (await adminApi(UpdateCheckPolicyDocument, { input })).updateCheckPolicy;
}

export async function setCheckSchedule(input: {
    checkCode: string;
    stage: string | null;
    branchId: string | null;
    warnFrom: string | null;
    blockFrom: string | null;
}): Promise<void> {
    await adminApi(SetCheckScheduleDocument, { input });
}

export async function resetCheckPolicyOverride(
    checkCode: string,
    stage: string,
    branchId: string,
): Promise<boolean> {
    return (await adminApi(ResetCheckPolicyOverrideDocument, { checkCode, stage, branchId }))
        .resetCheckPolicyOverride;
}
