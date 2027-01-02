import { APPROVAL_METRIC_BY_SOURCE } from '@mivend/plugin-sales-planning';
import { GraphQLError } from 'graphql';

import { documentNumberOf, httpsLink } from '../request-links';
import { distributionBody, type DistributionSize } from './distribution-plan-body';
import type { DistributionBody } from './distribution-plan-body';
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
    // Fact source frozen into the KPI; decides the money metric the service totals.
    factSource: string | null;
    // count: the amount is a number of active customers, not minor units of money.
    unit: string;
    amountMinor: number;
    // Company part: every KPI line of the company; absent for the other kinds.
    companyTotals?: CompanyTotalFact[];
    // Distribution part: the whole plan; departmentErpId and names carry the company identity.
    distribution?: DistributionSize;
}

export interface CompanyTotalFact {
    metric: string;
    factSource: string | null;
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
        planKind?: DistributionBody['planKind'];
        composition?: DistributionBody['composition'];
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
export const WEIGHT_METRIC = 'weight-kg';
const WEIGHT_UNIT = 'weight_kg';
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

// Integer grams to an exact decimal string of kilograms with three decimals.
export function gramsToKilograms(grams: number): string {
    if (!Number.isSafeInteger(grams)) throw new Error(`Weight must be whole grams, got ${grams}`);
    const sign = grams < 0 ? '-' : '';
    const abs = Math.abs(grams);
    return `${sign}${Math.trunc(abs / 1000)}.${String(abs % 1000).padStart(3, '0')}`;
}

export const PLAN_COMPANY_NO_TOTALS = 'PLAN_COMPANY_NO_TOTALS';

// The only money measures the service knows.
export const PLAN_MONEY_METRICS = ['turnover', 'gross-profit'] as const;
export const PLAN_KPI_NOT_APPROVABLE = 'PLAN_KPI_NOT_APPROVABLE';

const moneyMetricOf = (factSource: string | null): string | null =>
    factSource === null ? null : (APPROVAL_METRIC_BY_SOURCE[factSource] ?? null);

const countTotal = (count: number): { metric: string; amount: string } => ({
    metric: ACTIVE_CUSTOMERS_METRIC,
    amount: countToText(count),
});

// A company goes up with its money KPIs and its one count KPI; counts are never summed, other KPIs have no total.
function companyTotalsOf(
    lines: readonly CompanyTotalFact[],
): Array<{ metric: string; amount: string }> {
    const money: Array<{ metric: string; amount: string }> = [];
    for (const line of lines) {
        const metric = line.unit === 'money' ? moneyMetricOf(line.factSource) : null;
        // The service takes one total per metric: the first KPI of a metric speaks for the company.
        if (metric && !money.some(total => total.metric === metric)) {
            money.push({ metric, amount: minorToDecimal(line.amountMinor) });
        }
    }
    const counts = lines.filter(line => line.unit === 'count');
    const totals = counts.length === 1 ? [...money, countTotal(counts[0].amountMinor)] : money;
    if (totals.length === 0) {
        throw new GraphQLError(
            'A company is sent for approval with a turnover, gross profit or active customers KPI',
            { extensions: { code: PLAN_COMPANY_NO_TOTALS } },
        );
    }
    return totals;
}

// A part sends the metric the service knows, never the KPI code, which stays in the plan.
function partTotal(facts: PartFacts): { metric: string; amount: string } {
    if (facts.unit === 'count') return countTotal(facts.amountMinor);
    if (facts.unit === WEIGHT_UNIT) {
        return { metric: WEIGHT_METRIC, amount: gramsToKilograms(facts.amountMinor) };
    }
    const metric = moneyMetricOf(facts.factSource);
    if (!metric) {
        throw new GraphQLError(
            'A money KPI is sent for approval only with a turnover or gross profit fact source',
            { extensions: { code: PLAN_KPI_NOT_APPROVABLE } },
        );
    }
    return { metric, amount: minorToDecimal(facts.amountMinor) };
}

// A distribution part carries its own total, which distributionBody sets.
const totalsOf = (facts: PartFacts): Array<{ metric: string; amount: string }> => {
    if (facts.companyTotals) return companyTotalsOf(facts.companyTotals);
    return facts.distribution ? [] : [partTotal(facts)];
};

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
            scope: {
                kind: facts.distribution ? 'company' : facts.partKind,
                subjectName: (facts.subjectName?.trim() || departmentName).slice(0, 200),
            },
            department: { id: facts.departmentErpId, name: departmentName },
            totals: totalsOf(facts),
            ...(facts.distribution && distributionBody(facts.distribution)),
        },
    };
}
