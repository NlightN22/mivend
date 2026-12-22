import { httpsLink, linksField, partnerUrlFor, type RequestLink } from '../request-links';
import type { UserRef } from '../types';

export const REBATE_PARTICIPATION_APPROVAL_TYPE = 'rebate.participation';

export interface RebateParticipationFacts {
    participationUuid: string;
    attempt: number;
    programUuid: string;
    programNumber: string;
    currency: string;
    partnerUuid: string;
    partnerId: number;
    partnerName: string;
    rejoinDate: string;
    previousExitDate: string | null;
    comment: string | null;
    goalCommitmentId: string | null;
    // Minor units of the program currency.
    goalAmount: number | null;
    // Null: the program sets no per-participant limit, the cost is unknown.
    limitPerParticipant: number | null;
    scale: Array<{ ratePercent: number }>;
    initiatorErpId: string;
}

export interface RebateParticipationBody {
    source: string;
    approvalType: typeof REBATE_PARTICIPATION_APPROVAL_TYPE;
    documentId: string;
    documentVersion: number;
    initiator: UserRef;
    currency: string;
    documentUrl?: string;
    links?: RequestLink[];
    rebateParticipation: {
        programNumber: string;
        programUuid: string;
        partner: { id: string; name: string };
        rejoinDate: string;
        previousExitDate?: string;
        comment?: string;
        goalCommitmentId?: string;
        goal?: { value: number; currency: string };
        facts: { concessionEstimate: number | null; maxRatePercent: number };
    };
}

export function buildRebateParticipationBody(
    facts: RebateParticipationFacts,
    options: { sourceId: string; managerPublicUrl?: string },
): RebateParticipationBody {
    const documentUrl = httpsLink(
        options.managerPublicUrl,
        `/commercial-terms/rebate-programs/${facts.programUuid}`,
    );
    return {
        source: options.sourceId,
        approvalType: REBATE_PARTICIPATION_APPROVAL_TYPE,
        documentId: facts.participationUuid,
        documentVersion: facts.attempt,
        initiator: { system: 'erp', id: facts.initiatorErpId },
        currency: facts.currency,
        ...(documentUrl && { documentUrl }),
        ...linksField([['partner', partnerUrlFor(options.managerPublicUrl, facts.partnerId)]]),
        rebateParticipation: {
            programNumber: facts.programNumber.slice(0, 64),
            programUuid: facts.programUuid,
            partner: {
                id: facts.partnerUuid,
                name: facts.partnerName.slice(0, 200) || 'Партнёр без названия',
            },
            rejoinDate: facts.rejoinDate,
            ...(facts.previousExitDate && { previousExitDate: facts.previousExitDate }),
            ...(facts.comment && { comment: facts.comment.slice(0, 2000) }),
            ...(facts.goalCommitmentId && { goalCommitmentId: facts.goalCommitmentId }),
            ...(facts.goalAmount !== null && {
                goal: { value: facts.goalAmount, currency: facts.currency },
            }),
            facts: {
                concessionEstimate: facts.limitPerParticipant,
                maxRatePercent: Math.max(...facts.scale.map(step => step.ratePercent)),
            },
        },
    };
}
