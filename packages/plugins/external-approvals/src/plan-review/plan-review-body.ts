import { createHash } from 'crypto';

import { minorToDecimal } from '../plan/plan-request-body';
import { httpsLink, linksField, type RequestLink } from '../request-links';

export const PLAN_REVIEW_KIND = 'plan.review';
const MAX_SUMMARY = 2000;
const clip = (text: string, max: number): string => text.trim().slice(0, max);

export interface PlanReviewFacts {
    changeUuid: string;
    planId: number;
    planNumber: string;
    ownerErpId: string;
    departmentErpId: string;
    departmentName: string | null;
    territoryName: string;
    productTerritoryName: string;
    effectiveFrom: string;
    transfer?: 'in' | 'out';
    products: number;
    customers: number;
    planAmountMinor: number;
    currency: string;
}

export interface PlanReviewBody {
    source: string;
    kind: typeof PLAN_REVIEW_KIND;
    businessKey: string;
    revision: number;
    assignee: { system: 'erp'; id: string };
    links?: RequestLink[];
    department?: { id: string; name: string };
    planReview?: Record<string, unknown>;
    closed?: true;
    resolution?: PlanReviewResolution['resolution'];
    reason?: string;
}

export interface PlanReviewResolution {
    resolution: 'revised' | 'not-affected' | 'reassigned';
    reason?: string;
}

// The first task of a change keeps the change uuid; each further one (another plan or owner) gets a counted suffix.
export const planReviewKey = (changeUuid: string, earlierTasks: number): string =>
    earlierTasks === 0 ? changeUuid : `${changeUuid}:${earlierTasks}`;

export const reviewIdempotencyKey = (businessKey: string, revision: number): string =>
    createHash('sha256').update(`${businessKey}\n${revision}`).digest('hex');

const summaryOf = (facts: PlanReviewFacts): string => {
    if (!facts.transfer) {
        return `From ${facts.effectiveFrom}: ${facts.products} products of ${facts.customers} customers of the territory moved to "${facts.productTerritoryName}".`;
    }
    const direction =
        facts.transfer === 'in' ? 'into the territory from' : 'out of the territory to';
    return `From ${facts.effectiveFrom}: ${facts.customers} customers move ${direction} "${facts.productTerritoryName}".`;
};

export const rangeSummaryOf = (facts: PlanReviewFacts): string =>
    clip(summaryOf(facts), MAX_SUMMARY);

export function buildPlanReviewBody(input: {
    sourceId: string;
    managerPublicUrl?: string;
    businessKey: string;
    revision: number;
    facts: PlanReviewFacts;
}): PlanReviewBody {
    const { facts } = input;
    const revisionFormUrl = httpsLink(input.managerPublicUrl, `/sales-plans/${facts.planId}`);
    return {
        source: input.sourceId,
        kind: PLAN_REVIEW_KIND,
        businessKey: input.businessKey,
        revision: input.revision,
        assignee: { system: 'erp', id: facts.ownerErpId },
        ...linksField([['document', revisionFormUrl]]),
        ...(facts.departmentName && {
            department: { id: facts.departmentErpId, name: clip(facts.departmentName, 200) },
        }),
        planReview: {
            planNumber: facts.planNumber,
            territoryName: clip(facts.territoryName, 200) || facts.planNumber,
            productTerritoryName: clip(facts.productTerritoryName, 200) || facts.changeUuid,
            rangeSummary: rangeSummaryOf(facts),
            effectiveDate: facts.effectiveFrom,
            planAmount: { amount: minorToDecimal(facts.planAmountMinor), currency: facts.currency },
            ...(revisionFormUrl && { revisionFormUrl }),
        },
    };
}

export function buildPlanReviewCloseBody(input: {
    sourceId: string;
    businessKey: string;
    revision: number;
    ownerErpId: string;
    resolution?: PlanReviewResolution | null;
}): PlanReviewBody {
    return {
        source: input.sourceId,
        kind: PLAN_REVIEW_KIND,
        businessKey: input.businessKey,
        revision: input.revision,
        assignee: { system: 'erp', id: input.ownerErpId },
        closed: true,
        ...(input.resolution && {
            resolution: input.resolution.resolution,
            ...(input.resolution.reason && {
                reason: clip(input.resolution.reason, MAX_SUMMARY),
            }),
        }),
    };
}
