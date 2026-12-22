import type { AssortmentCounts } from '@mivend/plugin-rebate';

import { httpsLink, linksField, type RequestLink } from '../request-links';
import type { UserRef } from '../types';
import { recipientBlock } from './rebate-recipient-ref';
import type { RebateRecipientRef } from './rebate-recipient-ref';
import { assortmentResult } from './rebate-assortment-ref';
import { baseSourcePhrase, templateName } from './rebate-words';

export const REBATE_SETTLEMENT_APPROVAL_TYPE = 'rebate.settlement';

export interface RebateSettlementFacts {
    settlementUuid: string;
    number: string;
    revision: number;
    currency: string;
    partnerUuid: string;
    partnerId: number;
    partnerName: string;
    recipient: RebateRecipientRef | null;
    basisKind: 'agreement' | 'program';
    basisUuid: string;
    basisNumber: string;
    templateKey: string;
    ownTemplateName: string | null;
    periodFrom: string;
    periodTo: string;
    turnover: number;
    ratePercent: number;
    calculatedAmount: number;
    adjustmentAmount: number;
    adjustmentReasons: string[];
    assortment: AssortmentCounts | null;
    baseFigure: { effective: number; basePeriod: string; dataDate: string } | null;
    // Net shipped kilograms of a volume settlement as the database prints them.
    volumeKg?: string | null;
    initiatorErpId: string;
}

export interface RebateSettlementBody {
    source: string;
    approvalType: typeof REBATE_SETTLEMENT_APPROVAL_TYPE;
    documentId: string;
    documentNumber: string;
    documentVersion: number;
    initiator: UserRef;
    currency: string;
    documentUrl?: string;
    links?: RequestLink[];
    rebateSettlement: {
        partner: { id: string; name: string; url?: string };
        basis: {
            kind: 'agreement' | 'program';
            id: string;
            number: string;
            name: string;
            url?: string;
        };
        period: { from: string; to: string };
        turnover: number;
        ratePercent: number;
        calculatedAmount: number;
        adjustment?: { amount: number; reason: string };
        totalAmount: number;
        achievedVolumeKg?: string;
        recipient?: RebateRecipientRef;
        assortment?: AssortmentCounts;
        baseFigure?: { amount: number; source: string; dataDate: string };
    };
}

// Money stays in minor units; several corrections are sent as one signed sum with their reasons.
export function buildRebateSettlementBody(
    facts: RebateSettlementFacts,
    options: { sourceId: string; managerPublicUrl?: string },
): RebateSettlementBody {
    const link = (path: string): string | undefined => httpsLink(options.managerPublicUrl, path);
    const documentUrl = link(`/commercial-terms/rebate-settlements/${facts.settlementUuid}`);
    const partnerUrl = link(`/partners/${facts.partnerId}`);
    const basisPath = facts.basisKind === 'program' ? 'rebate-programs' : 'rebate-agreements';
    const basisUrl = link(`/commercial-terms/${basisPath}/${facts.basisUuid}`);
    const reason = facts.adjustmentReasons.join('; ').slice(0, 1000);
    return {
        source: options.sourceId,
        approvalType: REBATE_SETTLEMENT_APPROVAL_TYPE,
        documentId: facts.settlementUuid,
        documentNumber: facts.number.slice(0, 100),
        documentVersion: facts.revision,
        initiator: { system: 'erp', id: facts.initiatorErpId },
        currency: facts.currency,
        ...(documentUrl && { documentUrl }),
        ...linksField([['partner', partnerUrl]]),
        rebateSettlement: {
            partner: {
                id: facts.partnerUuid,
                name: facts.partnerName.slice(0, 200),
                ...(partnerUrl && { url: partnerUrl }),
            },
            basis: {
                kind: facts.basisKind,
                id: facts.basisUuid,
                number: facts.basisNumber.slice(0, 64),
                name: templateName(facts.templateKey, facts.ownTemplateName),
                ...(basisUrl && { url: basisUrl }),
            },
            period: { from: facts.periodFrom, to: facts.periodTo },
            turnover: facts.turnover,
            ratePercent: facts.ratePercent,
            calculatedAmount: facts.calculatedAmount,
            ...(facts.adjustmentAmount !== 0 && {
                adjustment: { amount: facts.adjustmentAmount, reason },
            }),
            totalAmount: facts.calculatedAmount + facts.adjustmentAmount,
            // The contract takes no sign: a volume that returns made negative is not sent.
            ...(!!facts.volumeKg &&
                !facts.volumeKg.startsWith('-') && { achievedVolumeKg: facts.volumeKg }),
            ...recipientBlock(facts.recipient),
            ...assortmentResult(facts.assortment),
            ...(facts.baseFigure && {
                baseFigure: {
                    amount: facts.baseFigure.effective,
                    source: baseSourcePhrase(facts.baseFigure.basePeriod),
                    dataDate: facts.baseFigure.dataDate.slice(0, 10),
                },
            }),
        },
    };
}
