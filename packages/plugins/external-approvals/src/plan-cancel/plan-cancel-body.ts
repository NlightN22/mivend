import { minorToDecimal } from '../plan/plan-request-body';
import { documentNumberOf, httpsLink } from '../request-links';
import type { UserRef } from '../types';

export const PLAN_CANCEL_TYPE = 'sales-plan.cancellation';
// The only measures the service knows; other KPIs of a plan have no total there.
export const CANCEL_TOTAL_METRICS = ['turnover', 'gross-profit'] as const;

export interface PlanCancelFacts {
    cancellationId: number;
    cancellationNumber: string;
    revision: number;
    reason: string;
    versionUuid: string;
    versionNumber: string;
    planId: number;
    periodStart: string;
    periodEnd: string;
    departmentErpId: string;
    departmentName: string | null;
    initiatorErpId: string;
    currency: string;
    totals: Array<{ metric: string; amountMinor: number }>;
    customerCount: number;
    // Null for a plan without a territory: it has no product territories to count.
    productTerritoryCount: number | null;
}

export interface PlanCancelBody {
    source: string;
    approvalType: typeof PLAN_CANCEL_TYPE;
    documentId: string;
    documentVersion: number;
    documentNumber?: string;
    initiator: UserRef;
    currency?: string;
    documentUrl?: string;
    salesPlanCancellation: {
        number: string;
        period: { from: string; to: string };
        department: { id: string; name: string };
        scope: { kind: 'department'; subjectName: string };
        totals?: Array<{ metric: string; amount: string }>;
        reason: string;
        composition: { customerCount: number; productTerritoryCount?: number };
        planUrl?: string;
    };
}

export function buildPlanCancelBody(
    facts: PlanCancelFacts,
    options: { sourceId: string; managerPublicUrl?: string },
): PlanCancelBody {
    const planUrl = httpsLink(options.managerPublicUrl, `/sales-plans/${facts.planId}`);
    const documentNumber = documentNumberOf(facts.cancellationNumber);
    const name = (facts.departmentName?.trim() || facts.departmentErpId).slice(0, 200);
    const totals = facts.totals.map(total => ({
        metric: total.metric,
        amount: minorToDecimal(total.amountMinor),
    }));
    return {
        source: options.sourceId,
        approvalType: PLAN_CANCEL_TYPE,
        documentId: facts.versionUuid,
        documentVersion: facts.revision,
        ...(documentNumber && { documentNumber }),
        initiator: { system: 'erp', id: facts.initiatorErpId },
        ...(totals.length > 0 && { currency: facts.currency }),
        ...(planUrl && { documentUrl: planUrl }),
        salesPlanCancellation: {
            number: facts.versionNumber,
            period: { from: facts.periodStart, to: facts.periodEnd },
            department: { id: facts.departmentErpId, name },
            scope: { kind: 'department', subjectName: name },
            ...(totals.length > 0 && { totals }),
            reason: facts.reason,
            composition: {
                customerCount: facts.customerCount,
                ...(facts.productTerritoryCount !== null && {
                    productTerritoryCount: facts.productTerritoryCount,
                }),
            },
            ...(planUrl && { planUrl }),
        },
    };
}
