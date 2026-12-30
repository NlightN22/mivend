import { customerUrlFor, documentNumberOf, httpsLink, linksField } from '../request-links';
import { grantBenefitNote, type GrantBenefitFacts } from './grant-benefit-note';
import { grantFundingNote, type GrantFundingFacts } from './grant-funding-note';
import { grantFactsBlock, type GrantApproverFacts } from './grant-facts';
import type { UserRef } from '../types';

export const GRANT_APPROVAL_TYPE = 'discount.grant';

export interface GrantFacts extends GrantFundingFacts {
    // The manager page of this grant; the list when unknown.
    documentPath?: string;
    grantRequestUuid: string;
    version: number;
    number: string;
    ruleErpId: string;
    percent: number;
    validTo: string;
    counterparties: Array<{ id: number; erpId: string; name: string }>;
    justification: string;
    commitmentMissAction?: string | null;
    supersedesDiscountRuleId: string | null;
    initiatorErpId: string;
    // Set for terms that are not an additional discount.
    benefit?: GrantBenefitFacts;
    approverFacts?: GrantApproverFacts;
    // The page of the signed commitment document, sent for the customer-signed level.
    signedCommitmentUrl?: string;
}

// The contract has no gift or bundle kind; they are an additional discount whose note says what is granted.
const contractKind = (type: string | undefined): string =>
    !type || type === 'gift' || type === 'bundle' ? 'additional-discount' : type;

export const ALL_CUSTOMERS_SCOPE = 'all-customers';

const UNMET_CONSEQUENCES = {
    do_not_renew: 'do-not-renew',
    stop: 'stop-further-application',
    recalculate: 'recalculate',
    target_only: 'no-sanction',
} as const;

type UnmetConsequence = (typeof UNMET_CONSEQUENCES)[keyof typeof UNMET_CONSEQUENCES];

// The contract has no field for the price list or the products of a price, so the approver reads them first.
function justificationOf(facts: GrantFacts): string {
    const benefit = facts.benefit ? grantBenefitNote(facts.benefit, facts.percent) : '';
    const notes = [benefit.slice(0, 1500), grantFundingNote(facts)].filter(Boolean);
    const head = notes.length > 0 ? `${notes.join('\n')}\n\n` : '';
    return `${head}${facts.justification.trim().slice(0, 4000 - head.length)}`;
}

export interface GrantRequestBody {
    source: string;
    approvalType: typeof GRANT_APPROVAL_TYPE;
    documentId: string;
    documentVersion: number;
    initiator: UserRef;
    documentNumber?: string;
    documentUrl?: string;
    links?: Array<{ kind: string; url: string }>;
    discountGrant: {
        scope?: typeof ALL_CUSTOMERS_SCOPE;
        number: string;
        discountRuleId: string;
        percent: number;
        benefitKind: string;
        fixedPrice?: { amount: number; currency: string };
        unmetConsequence?: UnmetConsequence;
        validTo: string;
        counterparties?: Array<{ id: string; name: string; url?: string }>;
        justification: string;
        supersedesDiscountRuleId?: string;
        facts?: GrantApproverFacts;
    };
}

// Only a fixed price carries money; the counterparty list is the snapshot the approver sees. No counterparties means a company-wide grant (scope all-customers).
export function buildGrantRequestBody(
    facts: GrantFacts,
    options: { sourceId: string; managerPublicUrl?: string },
): GrantRequestBody {
    const documentUrl = httpsLink(options.managerPublicUrl, facts.documentPath ?? '/discounts');
    const documentNumber = documentNumberOf(facts.number);
    const { fixedPrice, currencyCode, type } = facts.benefit ?? {};
    const unmet = UNMET_CONSEQUENCES[facts.commitmentMissAction as keyof typeof UNMET_CONSEQUENCES];
    return {
        source: options.sourceId,
        approvalType: GRANT_APPROVAL_TYPE,
        documentId: facts.grantRequestUuid,
        documentVersion: facts.version,
        initiator: { system: 'erp', id: facts.initiatorErpId },
        ...(documentNumber && { documentNumber }),
        ...(documentUrl && { documentUrl }),
        ...linksField([['signed-commitment', facts.signedCommitmentUrl]]),
        discountGrant: {
            ...(facts.counterparties.length === 0 && { scope: ALL_CUSTOMERS_SCOPE }),
            number: facts.number,
            discountRuleId: facts.ruleErpId,
            percent: facts.percent,
            benefitKind: contractKind(type),
            ...(type === 'fixed-price' && {
                fixedPrice: { amount: fixedPrice as number, currency: currencyCode as string },
            }),
            ...(unmet && { unmetConsequence: unmet }),
            validTo: facts.validTo,
            ...(facts.counterparties.length > 0 && {
                counterparties: facts.counterparties.map(c => {
                    const url = customerUrlFor(options.managerPublicUrl, c.id);
                    return {
                        id: c.erpId,
                        name: c.name.trim().slice(0, 200) || c.erpId.slice(0, 200),
                        ...(url && { url }),
                    };
                }),
            }),
            justification: justificationOf(facts),
            ...(facts.supersedesDiscountRuleId && {
                supersedesDiscountRuleId: facts.supersedesDiscountRuleId,
            }),
            ...(facts.approverFacts && { facts: grantFactsBlock(facts.approverFacts) }),
        },
    };
}
