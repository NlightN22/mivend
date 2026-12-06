import { tr } from './lazyLabels';
import { toneOfConsequence } from './problemTone';
import type { OrderCheckFinding } from './orderCheckMessages';
import { buildPolicyRows, type PolicyRow } from './checkPolicyRows';
import type { CheckDefinition, CheckPolicy } from '../api/checkPolicies';
import type { StatusBadgeVariant } from '@mivend/ui-kit';

export interface FindingConsequence {
    consequence: string;
    label: string;
    variant: StatusBadgeVariant;
    holdsConfirmation: boolean;
}

const LABEL_KEYS: Record<string, string> = {
    info: 'info',
    warn: 'warn',
    hold: 'hold',
    block: 'block',
    'require-approval': 'requireApproval',
};

// The badge follows the same consequence mapping as the line mark; `info` keeps its neutral blue badge.
function badgeVariantOf(consequence: string): StatusBadgeVariant {
    if (!(consequence in LABEL_KEYS)) return 'neutral';
    return consequence === 'info' ? 'info' : toneOfConsequence(consequence);
}
const STOPPING = new Set(['hold', 'block', 'require-approval']);

export function describeConsequence(consequence: string): FindingConsequence {
    const key = LABEL_KEYS[consequence];
    return {
        consequence,
        label: key ? tr(`orderLines.consequence.${key}`) : consequence,
        variant: badgeVariantOf(consequence),
        holdsConfirmation: STOPPING.has(consequence),
    };
}

export const OFF = 'off';
export const policyKey = (checkCode: string): string => `policy:${checkCode}`;
export const policyStageKey = (checkCode: string, stage: string): string =>
    `policy:${checkCode}:${stage}`;

function rowFor(rows: PolicyRow[], finding: OrderCheckFinding): PolicyRow | undefined {
    const ofCheck = rows.filter(r => r.checkCode === finding.checkCode);
    return ofCheck.find(r => r.stage === finding.stage) ?? ofCheck[0];
}

// Joins stored findings with the effective policy (branch override, else global) of their check and stage; none when the check is unknown or off.
export function consequencesByFinding(
    findings: OrderCheckFinding[],
    definitions: CheckDefinition[],
    policies: CheckPolicy[],
    branchId: string | null = null,
): Map<string, FindingConsequence> {
    const rows = buildPolicyRows(definitions, policies, branchId);
    const result = new Map<string, FindingConsequence>();
    // The effective policy of each check, for a condition read live before a run stored its finding.
    for (const row of rows) {
        const live = describeConsequence(row.enabled ? row.consequence : OFF);
        result.set(policyStageKey(row.checkCode, row.stage), live);
        if (row.stage === 'on-edit') result.set(policyKey(row.checkCode), live);
    }
    for (const finding of findings) {
        const row = rowFor(rows, finding);
        if (row?.enabled) result.set(finding.id, describeConsequence(row.consequence));
    }
    return result;
}
