import { Logger } from '@nestjs/common';

import { loggerCtx } from '../types';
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

export interface GrantRequestBody {
    source: string;
    approvalType: typeof GRANT_APPROVAL_TYPE;
    documentId: string;
    documentVersion: number;
    initiator: UserRef;
    documentUrl?: string;
    discountGrant: {
        number: string;
        discountRuleId: string;
        percent: number;
        validTo: string;
        counterparties: Array<{ id: string; name: string }>;
        justification: string;
        supersedesDiscountRuleId?: string;
    };
}

function documentUrlFor(base: string | undefined): string | undefined {
    if (!base) return undefined;
    const url = URL.canParse(base) ? new URL('/discounts', base) : null;
    if (url?.protocol === 'https:') return url.toString();
    Logger.warn('MANAGER_PUBLIC_URL is not an https URL: documentUrl is omitted', loggerCtx);
    return undefined;
}

// Currency is not part of this kind; the counterparty list is the snapshot the approver sees.
export function buildGrantRequestBody(
    facts: GrantFacts,
    options: { sourceId: string; managerPublicUrl?: string },
): GrantRequestBody {
    const documentUrl = documentUrlFor(options.managerPublicUrl);
    return {
        source: options.sourceId,
        approvalType: GRANT_APPROVAL_TYPE,
        documentId: facts.grantRequestUuid,
        documentVersion: facts.version,
        initiator: { system: 'erp', id: facts.initiatorErpId },
        ...(documentUrl && { documentUrl }),
        discountGrant: {
            number: facts.number,
            discountRuleId: facts.ruleErpId,
            percent: facts.percent,
            validTo: facts.validTo,
            counterparties: facts.counterparties.map(c => ({
                id: c.erpId,
                name: c.name.slice(0, 200),
            })),
            justification: facts.justification.slice(0, 4000),
            ...(facts.supersedesDiscountRuleId && {
                supersedesDiscountRuleId: facts.supersedesDiscountRuleId,
            }),
        },
    };
}
