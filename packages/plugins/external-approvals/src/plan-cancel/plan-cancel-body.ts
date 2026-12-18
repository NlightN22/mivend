import {
    ACTIVE_CUSTOMERS_METRIC,
    PLAN_MONEY_METRICS,
    countToText,
    minorToDecimal,
} from '../plan/plan-request-body';
import { distributionBody, type DistributionSize } from '../plan/distribution-plan-body';
import type { DistributionBody } from '../plan/distribution-plan-body';
import { documentNumberOf, httpsLink } from '../request-links';
import type { UserRef } from '../types';

export const PLAN_CANCEL_TYPE = 'sales-plan.cancellation';
// Other KPIs of a plan have no total in the service.
export const CANCEL_TOTAL_METRICS = PLAN_MONEY_METRICS;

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
    scopeKind: 'department' | 'company';
    // A company plan: the first company's ERP id and the legal names of all its companies.
    departmentErpId: string;
    departmentName: string | null;
    initiatorErpId: string;
    currency: string;
    totals: Array<{ metric: string; amountMinor: number }>;
    // The one count top line of the version; null when there is none or several (counts are never summed).
    activeCustomers: number | null;
    customerCount: number;
    // Null for a plan without a territory: it has no product territories to count.
    productTerritoryCount: number | null;
    // A distribution plan: its count total and size replace the money and customer figures.
    distribution?: DistributionSize;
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
        scope: { kind: 'department' | 'company'; subjectName: string };
        totals?: Array<{ metric: string; amount: string }>;
        reason: string;
        planKind?: DistributionBody['planKind'];
        composition:
            | { customerCount: number; productTerritoryCount?: number }
            | DistributionBody['composition'];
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
    const money = facts.totals.map(total => ({
        metric: total.metric,
        amount: minorToDecimal(total.amountMinor),
    }));
    const totals =
        facts.activeCustomers === null
            ? money
            : [
                  ...money,
                  { metric: ACTIVE_CUSTOMERS_METRIC, amount: countToText(facts.activeCustomers) },
              ];
    return {
        source: options.sourceId,
        approvalType: PLAN_CANCEL_TYPE,
        documentId: facts.versionUuid,
        documentVersion: facts.revision,
        ...(documentNumber && { documentNumber }),
        initiator: { system: 'erp', id: facts.initiatorErpId },
        ...(money.length > 0 && { currency: facts.currency }),
        ...(planUrl && { documentUrl: planUrl }),
        salesPlanCancellation: {
            number: facts.versionNumber,
            period: { from: facts.periodStart, to: facts.periodEnd },
            department: { id: facts.departmentErpId, name },
            scope: { kind: facts.scopeKind, subjectName: name },
            ...(totals.length > 0 && { totals }),
            reason: facts.reason,
            composition: {
                customerCount: facts.customerCount,
                ...(facts.productTerritoryCount !== null && {
                    productTerritoryCount: facts.productTerritoryCount,
                }),
            },
            ...(planUrl && { planUrl }),
            ...(facts.distribution && distributionBody(facts.distribution)),
        },
    };
}
