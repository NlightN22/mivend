import { Logger } from '@nestjs/common';

import { loggerCtx } from '../types';
import type { UserRef } from '../types';

export const PLAN_APPROVAL_TYPE = 'sales-plan.approval';

export interface PlanFacts {
    versionUuid: string;
    versionNumber: number;
    planId: number;
    planNumber: string;
    periodStart: string;
    periodEnd: string;
    basis: string;
    justification: string | null;
    departmentErpId: string;
    departmentName: string | null;
    ownerErpId: string;
    currency: string;
    totals: Array<{ metric: string; amountMinor: number }>;
}

export interface PlanRequestBody {
    source: string;
    approvalType: typeof PLAN_APPROVAL_TYPE;
    documentId: string;
    documentVersion: number;
    initiator: UserRef;
    counterparty?: never;
    currency: string;
    documentUrl?: string;
    participants: { manager: UserRef };
    salesPlan: {
        number: string;
        period: { from: string; to: string };
        basis: string;
        justification?: string;
        department: { id: string; name?: string };
        totals: Array<{ metric: string; amount: number }>;
    };
}

function documentUrlFor(base: string | undefined, planId: number): string | undefined {
    if (!base) return undefined;
    const url = URL.canParse(base) ? new URL(`/sales-plans/${planId}`, base) : null;
    if (url?.protocol === 'https:') return url.toString();
    Logger.warn('MANAGER_PUBLIC_URL is not an https URL: documentUrl is omitted', loggerCtx);
    return undefined;
}

export function buildPlanRequestBody(
    facts: PlanFacts,
    options: { sourceId: string; managerPublicUrl?: string },
): PlanRequestBody {
    const owner: UserRef = { system: 'erp', id: facts.ownerErpId };
    const documentUrl = documentUrlFor(options.managerPublicUrl, facts.planId);
    return {
        source: options.sourceId,
        approvalType: PLAN_APPROVAL_TYPE,
        documentId: facts.versionUuid,
        documentVersion: facts.versionNumber,
        initiator: owner,
        currency: facts.currency,
        ...(documentUrl && { documentUrl }),
        participants: { manager: owner },
        salesPlan: {
            number: `${facts.planNumber}-${String(facts.versionNumber).padStart(2, '0')}`,
            period: { from: facts.periodStart, to: facts.periodEnd },
            basis: facts.basis,
            ...(facts.justification && { justification: facts.justification }),
            department: {
                id: facts.departmentErpId,
                ...(facts.departmentName && { name: facts.departmentName }),
            },
            totals: facts.totals.map(t => ({ metric: t.metric, amount: t.amountMinor / 100 })),
        },
    };
}
