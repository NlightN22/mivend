import { UserInputError } from '@vendure/core';

import { COUNT_UNIT, MAX_PLAN_COUNT } from './count-kpi';
import type { LineDraft } from './line-tree';
import type { FrozenKpi, PlanLineKind } from './types';

export const DISTRIBUTION_MODEL_KIND = 'distribution';
export const DISTRIBUTION_APPROVAL_NOT_AVAILABLE = 'DISTRIBUTION_PLAN_APPROVAL_NOT_AVAILABLE';

// The planned quantity is a whole number of partners; the target equals it.
export interface DistributionLineInput {
    territoryId: string;
    brandErpId: string;
    metric: string;
    count: number;
}

// A line subject is the territory id and the brand ERP id; the id is split at the first colon only.
export const distributionSubject = (territoryId: number | string, brandErpId: string): string =>
    `${territoryId}:${brandErpId}`;

export function parseDistributionSubject(
    subjectId: string,
): { territoryId: number; brandErpId: string } | null {
    const at = subjectId.indexOf(':');
    const territoryId = Number(subjectId.slice(0, at));
    if (at < 1 || !Number.isSafeInteger(territoryId) || at === subjectId.length - 1) return null;
    return { territoryId, brandErpId: subjectId.slice(at + 1) };
}

export const isDistributionLine = (line: { kind: PlanLineKind }): boolean =>
    line.kind === 'distribution';

const isoDay = (day: string): Date => new Date(`${day}T00:00:00.000Z`);

// The distribution model plans by month: one plan covers one whole calendar month.
export function assertSingleMonth(periodStart: string, periodEnd: string): void {
    const start = isoDay(periodStart);
    const lastDay = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 0));
    if (start.getUTCDate() !== 1 || periodEnd !== lastDay.toISOString().slice(0, 10)) {
        throw new UserInputError('A distribution plan covers exactly one calendar month');
    }
}

// Partners are counted by a count KPI of the partner unit; the brand is the line, so the KPI carries no slice of its own.
export function assertDistributionKpis(kpis: Readonly<Record<string, FrozenKpi>>): void {
    for (const [code, kpi] of Object.entries(kpis)) {
        if (
            kpi.unit !== COUNT_UNIT ||
            kpi.count?.countingUnit !== 'partner' ||
            kpi.filters.length > 0
        ) {
            throw new UserInputError(
                `The KPI ${code} cannot be used in a distribution plan: pick a count KPI of partners without slice sets`,
            );
        }
    }
}

export function distributionDrafts(lines: readonly DistributionLineInput[]): LineDraft[] {
    return lines.map((line, index) => {
        const territoryId = Number(line.territoryId);
        if (!Number.isSafeInteger(territoryId) || territoryId < 1 || !line.brandErpId.trim()) {
            throw new UserInputError('A distribution line needs a territory and a brand');
        }
        if (!Number.isSafeInteger(line.count) || line.count < 0 || line.count > MAX_PLAN_COUNT) {
            throw new UserInputError(`A count is a whole number from 0 to ${MAX_PLAN_COUNT}`);
        }
        return {
            key: `distribution:${index}`,
            parentKey: null,
            kind: 'distribution',
            subjectId: distributionSubject(territoryId, line.brandErpId),
            metric: line.metric,
            targetAmount: line.count,
            proposalAmount: null,
            amount: line.count,
        };
    });
}

// A distribution plan holds distribution lines only and no other plan ever holds one.
export function assertLinesFitPlan(
    distributionPlan: boolean,
    lines: ReadonlyArray<{ kind: PlanLineKind }>,
): void {
    if (lines.some(line => isDistributionLine(line) !== distributionPlan)) {
        throw new UserInputError(
            distributionPlan
                ? 'A distribution plan holds distribution lines only'
                : 'Distribution lines belong to a distribution plan',
        );
    }
}
