import type { AssortmentTerms, GrowthTerms } from '@mivend/plugin-rebate';

import { httpsLink } from '../request-links';
import type { UserRef } from '../types';
import { periodDays, ZERO_BASE_POLICY } from './rebate-agreement-body';
import { assortmentBlock, type RebateAssortmentBlock } from './rebate-assortment-ref';
import { templateName, type ScopeConditions } from './rebate-words';

const COMPARISON: Record<string, string> = {
    previous: 'previous-period',
    'year-before': 'year-ago',
};

// The contract has no field for the minimum base, so it goes into the free text the approver reads.
const programGrowth = (terms: GrowthTerms): { comparison: string; zeroBasePolicy: string } => ({
    comparison: COMPARISON[terms.basePeriod] ?? terms.basePeriod,
    zeroBasePolicy: (terms.minimumBase
        ? `${ZERO_BASE_POLICY}. Минимальная база: ${(terms.minimumBase / 100).toFixed(2)}`
        : ZERO_BASE_POLICY
    ).slice(0, 500),
});

export const REBATE_PROGRAM_APPROVAL_TYPE = 'rebate.program';

export interface RebateProgramFacts {
    programUuid: string;
    number: string;
    version: number;
    currency: string;
    templateKey: string;
    ownTemplateName: string | null;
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
    assortment: AssortmentTerms | null;
    growth: GrowthTerms | null;
    scopeUuid: string;
    scopeVersion: number;
    participantsCount: number;
    conditions: ScopeConditions | null;
    belowFloorAllowed: boolean;
    fundingOwnPercent: number | null;
    fundingSupplierPercent: number | null;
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
    documentUrl?: string;
    rebateProgram: RebateAssortmentBlock & {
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
        growth?: { comparison: string; zeroBasePolicy: string };
        participantScope: {
            id: string;
            version: number;
            name: string;
            participantsCount: number;
            conditions?: ScopeConditions;
        };
        approverFacts: {
            programNumber: string;
            belowFloorAllowed: boolean;
            plannedEffect: number | null;
            fundingOwnPercent: number | null;
            fundingSupplierPercent: number | null;
        };
        facts: { concessionEstimate: number | null; maxRatePercent: number; periodDays: number };
    };
}

// Only a 'stop' budget caps the whole program; any other cost is unknown (null), never zero.
export function buildRebateProgramBody(
    facts: RebateProgramFacts,
    options: { sourceId: string; managerPublicUrl?: string },
): RebateProgramBody {
    const documentUrl = httpsLink(
        options.managerPublicUrl,
        `/commercial-terms/rebate-programs/${facts.programUuid}`,
    );
    const estimate = facts.budgetPolicy === 'stop' ? facts.limitProgram : null;
    return {
        source: options.sourceId,
        approvalType: REBATE_PROGRAM_APPROVAL_TYPE,
        documentId: facts.programUuid,
        documentNumber: facts.number.slice(0, 100),
        documentVersion: facts.version,
        initiator: { system: 'erp', id: facts.initiatorErpId },
        currency: facts.currency,
        ...(documentUrl && { documentUrl }),
        rebateProgram: {
            template: {
                key: facts.templateKey.slice(0, 128),
                name: templateName(facts.templateKey, facts.ownTemplateName),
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
            ...assortmentBlock(facts.assortment),
            ...(facts.metric === 'growth' &&
                facts.growth && { growth: programGrowth(facts.growth) }),
            participantScope: {
                id: facts.scopeUuid,
                version: facts.scopeVersion,
                name: `Участники программы № ${facts.number}`.slice(0, 200),
                participantsCount: facts.participantsCount,
                ...(facts.conditions && { conditions: facts.conditions }),
            },
            approverFacts: {
                programNumber: facts.number.slice(0, 64),
                belowFloorAllowed: facts.belowFloorAllowed,
                plannedEffect: estimate !== null && estimate > 0 ? estimate : null,
                fundingOwnPercent: facts.fundingOwnPercent,
                fundingSupplierPercent: facts.fundingSupplierPercent,
            },
            facts: {
                concessionEstimate: estimate,
                maxRatePercent: Math.max(...facts.scale.map(step => step.ratePercent)),
                periodDays: periodDays(facts.periodFrom, facts.periodTo),
            },
        },
    };
}
