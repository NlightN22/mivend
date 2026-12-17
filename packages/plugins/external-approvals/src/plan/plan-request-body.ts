import { documentNumberOf, httpsLink } from '../request-links';
import type { UserRef } from '../types';

export const PLAN_APPROVAL_TYPE = 'sales-plan.approval';

export interface PartFacts {
    partId: number;
    partUuid: string;
    partRevision: number;
    partNumber: string;
    partKind: string;
    versionId: number;
    planId: number;
    periodStart: string;
    periodEnd: string;
    basis: string;
    justification: string | null;
    departmentErpId: string;
    departmentName: string | null;
    subjectName: string | null;
    submitterErpId: string;
    currency: string;
    metric: string;
    // count: the amount is a number of active customers, not minor units of money.
    unit: string;
    amountMinor: number;
}

export interface PlanRequestBody {
    source: string;
    approvalType: typeof PLAN_APPROVAL_TYPE;
    documentId: string;
    documentVersion: number;
    initiator: UserRef;
    currency: string;
    documentNumber?: string;
    documentUrl?: string;
    participants: { manager: UserRef };
    salesPlan: {
        number: string;
        period: { from: string; to: string };
        basis: string;
        justification?: string;
        scope: { kind: string; subjectName: string };
        department: { id: string; name: string };
        totals: Array<{ metric: string; amount: string }>;
    };
}

export const ACTIVE_CUSTOMERS_METRIC = 'active-customers';
const MAX_COUNT = 999_999_999;

// A count is a non-negative whole number of at most nine digits; the currency does not apply to it.
export function countToText(count: number): string {
    if (!Number.isSafeInteger(count) || count < 0 || count > MAX_COUNT) {
        throw new Error(`A count of active customers must be 0..${MAX_COUNT}, got ${count}`);
    }
    return String(count);
}

// Minor units to an exact decimal string; a float would round a large plan.
export function minorToDecimal(minor: number): string {
    const sign = minor < 0 ? '-' : '';
    const abs = Math.abs(minor);
    return `${sign}${Math.trunc(abs / 100)}.${String(abs % 100).padStart(2, '0')}`;
}

// The initiator is the person who submits the part; the service resolves the approver from them.
export function buildPlanRequestBody(
    facts: PartFacts,
    options: { sourceId: string; managerPublicUrl?: string },
): PlanRequestBody {
    const submitter: UserRef = { system: 'erp', id: facts.submitterErpId };
    const documentUrl = httpsLink(options.managerPublicUrl, `/sales-plans/${facts.planId}`);
    const documentNumber = documentNumberOf(facts.partNumber);
    const departmentName = (facts.departmentName?.trim() || facts.departmentErpId).slice(0, 200);
    return {
        source: options.sourceId,
        approvalType: PLAN_APPROVAL_TYPE,
        documentId: facts.partUuid,
        documentVersion: facts.partRevision,
        initiator: submitter,
        currency: facts.currency,
        ...(documentNumber && { documentNumber }),
        ...(documentUrl && { documentUrl }),
        participants: { manager: submitter },
        salesPlan: {
            number: facts.partNumber,
            period: { from: facts.periodStart, to: facts.periodEnd },
            basis: facts.basis,
            ...(facts.justification && { justification: facts.justification.slice(0, 4000) }),
            // The contract has no company scope yet: a company part goes up as a department-level one, named by the company.
            scope: {
                kind: facts.partKind === 'company' ? 'department' : facts.partKind,
                subjectName: (facts.subjectName?.trim() || departmentName).slice(0, 200),
            },
            department: { id: facts.departmentErpId, name: departmentName },
            totals: [
                facts.unit === 'count'
                    ? { metric: ACTIVE_CUSTOMERS_METRIC, amount: countToText(facts.amountMinor) }
                    : { metric: facts.metric, amount: minorToDecimal(facts.amountMinor) },
            ],
        },
    };
}
