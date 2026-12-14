import { documentNumberOf, httpsLink } from '../request-links';
import { grantBenefitNote, type GrantBenefitFacts } from './grant-benefit-note';
import type { UserRef } from '../types';

export const GRANT_APPROVAL_TYPE = 'discount.grant';

export interface GrantFacts {
    grantRequestUuid: string;
    version: number;
    number: string;
    ruleErpId: string;
    percent: number;
    validTo: string;
    counterparties: Array<{ erpId: string; name: string }>;
    justification: string;
    commitmentMissAction?: string | null;
    supersedesDiscountRuleId: string | null;
    initiatorErpId: string;
    // Set for terms that are not an additional discount.
    benefit?: GrantBenefitFacts;
}

export const ALL_CUSTOMERS_SCOPE = 'all-customers';

// The contract has no field for the note, so the approver reads it at the end of the justification.
const MISS_ACTION_TEXT: Record<string, { en: string; ru: string }> = {
    do_not_renew: { en: 'do not renew', ru: 'не продлевать' },
    stop: { en: 'stop further application', ru: 'прекратить дальнейшее применение' },
    recalculate: { en: 'recalculate per contract', ru: 'пересчитать по договору' },
    target_only: { en: 'no sanction, target only', ru: 'без санкций, только цель' },
};

function justificationOf(facts: GrantFacts): string {
    const action = MISS_ACTION_TEXT[facts.commitmentMissAction ?? ''];
    const note = action
        ? `\n\nЕсли обязательство не выполнено: ${action.ru} / If the commitment is not met: ${action.en}`
        : '';
    const benefit = facts.benefit ? grantBenefitNote(facts.benefit) : '';
    const head = benefit ? `${benefit.slice(0, 1500)}\n\n` : '';
    return `${head}${facts.justification.trim().slice(0, 4000 - note.length - head.length)}${note}`;
}

export interface GrantRequestBody {
    source: string;
    approvalType: typeof GRANT_APPROVAL_TYPE;
    documentId: string;
    documentVersion: number;
    initiator: UserRef;
    documentNumber?: string;
    documentUrl?: string;
    discountGrant: {
        scope?: typeof ALL_CUSTOMERS_SCOPE;
        number: string;
        discountRuleId: string;
        percent: number;
        validTo: string;
        counterparties?: Array<{ id: string; name: string }>;
        justification: string;
        supersedesDiscountRuleId?: string;
    };
}

// Currency is not part of this kind; the counterparty list is the snapshot the approver sees. No counterparties means a company-wide grant (scope all-customers).
export function buildGrantRequestBody(
    facts: GrantFacts,
    options: { sourceId: string; managerPublicUrl?: string },
): GrantRequestBody {
    const documentUrl = httpsLink(options.managerPublicUrl, '/discounts');
    const documentNumber = documentNumberOf(facts.number);
    return {
        source: options.sourceId,
        approvalType: GRANT_APPROVAL_TYPE,
        documentId: facts.grantRequestUuid,
        documentVersion: facts.version,
        initiator: { system: 'erp', id: facts.initiatorErpId },
        ...(documentNumber && { documentNumber }),
        ...(documentUrl && { documentUrl }),
        discountGrant: {
            ...(facts.counterparties.length === 0 && { scope: ALL_CUSTOMERS_SCOPE }),
            number: facts.number,
            discountRuleId: facts.ruleErpId,
            percent: facts.percent,
            validTo: facts.validTo,
            ...(facts.counterparties.length > 0 && {
                counterparties: facts.counterparties.map(c => ({
                    id: c.erpId,
                    name: c.name.trim().slice(0, 200) || c.erpId.slice(0, 200),
                })),
            }),
            justification: justificationOf(facts),
            ...(facts.supersedesDiscountRuleId && {
                supersedesDiscountRuleId: facts.supersedesDiscountRuleId,
            }),
        },
    };
}
