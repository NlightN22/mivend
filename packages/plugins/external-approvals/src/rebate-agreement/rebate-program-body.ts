import type { UserRef } from '../types';
import { periodDays } from './rebate-agreement-body';

// Not in the published contract of the approvals service yet: it is refused before sending until the kind is pinned.
export const REBATE_PROGRAM_APPROVAL_TYPE = 'rebate.program';

export interface RebateProgramFacts {
    programUuid: string;
    number: string;
    version: number;
    currency: string;
    templateKey: string;
    templateName: string;
    templateVersion: number;
    periodFrom: string;
    periodTo: string;
    settlementInterval: string;
    metric: string;
    scale: Array<{ threshold: number; ratePercent: number }>;
    limitPerParticipant: number | null;
    limitProgram: number | null;
    goalKind: string;
    goalAmount: number | null;
    budgetPolicy: string;
    scopeUuid: string;
    scopeVersion: number;
    initiatorErpId: string;
}

export interface RebateProgramBody {
    source: string;
    approvalType: typeof REBATE_PROGRAM_APPROVAL_TYPE;
    documentId: string;
    documentNumber: string;
    documentVersion: number;
    initiator: UserRef;
    currency: string;
    rebateProgram: {
        template: { key: string; name: string; version: number };
        period: { from: string; to: string };
        settlementInterval: string;
        metric: string;
        scale: Array<{ threshold: number; ratePercent: number }>;
        limitPerParticipant: number | null;
        limitProgram: number | null;
        goalKind: string;
        goalAmount: number | null;
        budgetPolicy: string;
        participantScope: { id: string; version: number };
        facts: { concessionEstimate: number | null; maxRatePercent: number; periodDays: number };
    };
}

// Only a 'stop' budget caps the whole program; any other cost is unknown (null), never zero.
export function buildRebateProgramBody(
    facts: RebateProgramFacts,
    options: { sourceId: string },
): RebateProgramBody {
    return {
        source: options.sourceId,
        approvalType: REBATE_PROGRAM_APPROVAL_TYPE,
        documentId: facts.programUuid,
        documentNumber: facts.number.slice(0, 100),
        documentVersion: facts.version,
        initiator: { system: 'erp', id: facts.initiatorErpId },
        currency: facts.currency,
        rebateProgram: {
            template: {
                key: facts.templateKey.slice(0, 128),
                name: facts.templateName.slice(0, 200),
                version: facts.templateVersion,
            },
            period: { from: facts.periodFrom, to: facts.periodTo },
            settlementInterval: facts.settlementInterval,
            metric: facts.metric,
            scale: facts.scale.map(step => ({
                threshold: step.threshold,
                ratePercent: step.ratePercent,
            })),
            limitPerParticipant: facts.limitPerParticipant,
            limitProgram: facts.limitProgram,
            goalKind: facts.goalKind,
            goalAmount: facts.goalAmount,
            budgetPolicy: facts.budgetPolicy,
            participantScope: { id: facts.scopeUuid, version: facts.scopeVersion },
            facts: {
                concessionEstimate: facts.budgetPolicy === 'stop' ? facts.limitProgram : null,
                maxRatePercent: Math.max(...facts.scale.map(step => step.ratePercent)),
                periodDays: periodDays(facts.periodFrom, facts.periodTo),
            },
        },
    };
}
