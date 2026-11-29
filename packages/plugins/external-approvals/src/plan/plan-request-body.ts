import { Logger } from '@nestjs/common';

import { loggerCtx } from '../types';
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
    amountMinor: number;
}

export interface PlanRequestBody {
    source: string;
    approvalType: typeof PLAN_APPROVAL_TYPE;
    documentId: string;
    documentVersion: number;
    initiator: UserRef;
    currency: string;
    documentUrl?: string;
    participants: { manager: UserRef };
    salesPlan: {
        number: string;
        period: { from: string; to: string };
        basis: string;
        justification?: string;
        scope: { kind: string; subjectName?: string };
        department: { id: string; name?: string };
        totals: Array<{ metric: string; amount: string }>;
    };
}

// Minor units to an exact decimal string; a float would round a large plan.
export function minorToDecimal(minor: number): string {
    const sign = minor < 0 ? '-' : '';
    const abs = Math.abs(minor);
    return `${sign}${Math.trunc(abs / 100)}.${String(abs % 100).padStart(2, '0')}`;
}

function documentUrlFor(base: string | undefined, planId: number): string | undefined {
    if (!base) return undefined;
    const url = URL.canParse(base) ? new URL(`/sales-plans/${planId}`, base) : null;
    if (url?.protocol === 'https:') return url.toString();
    Logger.warn('MANAGER_PUBLIC_URL is not an https URL: documentUrl is omitted', loggerCtx);
    return undefined;
}

// The initiator is the person who submits the part; the service resolves the approver from them.
export function buildPlanRequestBody(
    facts: PartFacts,
    options: { sourceId: string; managerPublicUrl?: string },
): PlanRequestBody {
    const submitter: UserRef = { system: 'erp', id: facts.submitterErpId };
    const documentUrl = documentUrlFor(options.managerPublicUrl, facts.planId);
    return {
        source: options.sourceId,
        approvalType: PLAN_APPROVAL_TYPE,
        documentId: facts.partUuid,
        documentVersion: facts.partRevision,
        initiator: submitter,
        currency: facts.currency,
        ...(documentUrl && { documentUrl }),
        participants: { manager: submitter },
        salesPlan: {
            number: facts.partNumber,
            period: { from: facts.periodStart, to: facts.periodEnd },
            basis: facts.basis,
            ...(facts.justification && { justification: facts.justification }),
            scope: {
                kind: facts.partKind,
                ...(facts.subjectName && { subjectName: facts.subjectName }),
            },
            department: {
                id: facts.departmentErpId,
                ...(facts.departmentName && { name: facts.departmentName }),
            },
            totals: [{ metric: facts.metric, amount: minorToDecimal(facts.amountMinor) }],
        },
    };
}
