import { tr } from './lazyLabels';
import type {
    CheckDefinition,
    CheckPolicy,
    ScheduledCheckDefinition,
    ScheduledCheckPolicy,
    ScheduleRefusal,
    ScheduleState,
} from '../api/checkPolicies';

export interface PolicyRow {
    key: string;
    checkCode: string;
    subjectType: string;
    description: string;
    stage: string;
    // The branch this row is edited for; null edits the global default.
    branchId: string | null;
    // A branch row that follows the global default (no override stored yet).
    inherited: boolean;
    allowedConsequences: string[];
    consequence: string;
    recipient: string;
    enabled: boolean;
    saved: { consequence: string; recipient: string; enabled: boolean };
    warnFrom: string;
    blockFrom: string;
    scheduleState: ScheduleState;
    // Why a schedule cannot be set on this row; the editor shows it instead of hiding the fields.
    scheduleRefusal: ScheduleRefusal | null;
    savedSchedule: { warnFrom: string; blockFrom: string };
}

function defaultEnabled(def: CheckDefinition, stage: string): boolean {
    const setting = def.defaultEnabled;
    return typeof setting === 'object' ? (setting[stage] ?? true) : setting;
}

// With a branch the effective row is its override, else the global row, else the declared default.
export function buildPolicyRows(
    defs: (CheckDefinition & Partial<ScheduledCheckDefinition>)[],
    policies: (CheckPolicy & Partial<ScheduledCheckPolicy>)[],
    branchId: string | null = null,
): PolicyRow[] {
    const find = (
        code: string,
        stage: string,
        branch: string | null,
    ): (CheckPolicy & Partial<ScheduledCheckPolicy>) | undefined =>
        policies.find(p => p.checkCode === code && p.stage === stage && p.branchId === branch);
    return defs.flatMap(def =>
        def.stages.map(stage => {
            const override = branchId ? find(def.code, stage, branchId) : undefined;
            const policy = override ?? find(def.code, stage, null);
            const state = {
                consequence:
                    policy?.consequence ?? def.stageDefaults?.[stage] ?? def.defaultConsequence,
                recipient: policy?.recipient ?? '',
                enabled: policy?.enabled ?? defaultEnabled(def, stage),
            };
            const schedule = {
                warnFrom: policy?.warnFrom ?? '',
                blockFrom: policy?.blockFrom ?? '',
            };
            return {
                key: `${def.code}:${stage}`,
                checkCode: def.code,
                subjectType: def.subjectType,
                description: def.description,
                stage,
                branchId,
                inherited: branchId !== null && !override,
                allowedConsequences: [
                    ...def.allowedConsequences,
                    ...(def.stageConsequences?.[stage] ?? []),
                ],
                ...state,
                saved: { ...state },
                ...schedule,
                scheduleState: policy?.scheduleState ?? 'none',
                scheduleRefusal: def.scheduleRefusals?.[stage] ?? null,
                savedSchedule: { ...schedule },
            };
        }),
    );
}

export function isRowDirty(row: PolicyRow): boolean {
    return (
        row.consequence !== row.saved.consequence ||
        row.recipient !== row.saved.recipient ||
        row.enabled !== row.saved.enabled
    );
}

export function isScheduleDirty(row: PolicyRow): boolean {
    return (
        row.warnFrom !== row.savedSchedule.warnFrom || row.blockFrom !== row.savedSchedule.blockFrom
    );
}

// `credit.limit` at `checkout` and the `payment.confirmation.*` matrix and `payment.credit.*` rows at `placement` are read by the placement
// decision, not by the staff-confirmation hold.
export function policyCaption(
    row: Pick<PolicyRow, 'checkCode' | 'stage' | 'consequence'>,
): string | null {
    if (row.stage === 'placement' && row.checkCode.startsWith('payment.confirmation.')) {
        return row.consequence === 'hold'
            ? tr('settingsSystem.policies.captionPlacementHold')
            : tr('settingsSystem.policies.captionPlacementRelease');
    }
    if (row.stage === 'placement' && row.checkCode.startsWith('payment.credit.')) {
        return row.consequence === 'hold'
            ? tr('settingsSystem.policies.captionCreditPlacementHold')
            : tr('settingsSystem.policies.captionCreditPlacementRelease');
    }
    if (row.checkCode !== 'credit.limit' || row.stage !== 'checkout') return null;
    return row.consequence === 'hold'
        ? tr('settingsSystem.policies.captionCreditHold')
        : tr('settingsSystem.policies.captionCreditRelease');
}
