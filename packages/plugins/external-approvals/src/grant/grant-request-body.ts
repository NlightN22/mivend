import { documentNumberOf, httpsLink } from '../request-links';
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
    supersedesDiscountRuleId: string | null;
    initiatorErpId: string;
}

export const ALL_CUSTOMERS_SCOPE = 'all-customers';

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
            justification: facts.justification.trim().slice(0, 4000),
            ...(facts.supersedesDiscountRuleId && {
                supersedesDiscountRuleId: facts.supersedesDiscountRuleId,
            }),
        },
    };
}
