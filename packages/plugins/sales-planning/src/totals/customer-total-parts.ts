import { dayBefore, uncoveredMonths, type DayRange } from './customer-total-months';
import type { CustomerTotalPartDto, TotalPlanState } from './customer-total.types';

export interface PlanDetailRow {
    counterpartyId: number;
    territoryId: number;
    planId: number;
    number: string;
    periodStart: string;
    periodEnd: string;
    amount: number;
    state: TotalPlanState;
}

export interface MembershipRow {
    counterpartyId: number;
    territoryId: number;
    validFrom: string;
    validTo: string | null;
}

export interface TerritoryLabel {
    id: number;
    name: string;
    type: string;
    channelName: string;
}

export interface CustomerParts {
    parts: CustomerTotalPartDto[];
    uncoveredMonths: string[];
}

// A membership is valid on [validFrom, validTo), so its last day is the one before validTo.
const memberRange = (row: MembershipRow, period: DayRange): DayRange => ({
    from: row.validFrom,
    to: row.validTo ? dayBefore(row.validTo) : period.to,
});

const countedRanges = (plans: readonly PlanDetailRow[]): DayRange[] =>
    plans.filter(p => p.state === 'counted').map(p => ({ from: p.periodStart, to: p.periodEnd }));

export function customerParts(
    period: DayRange,
    plans: readonly PlanDetailRow[],
    memberships: readonly MembershipRow[],
    territories: ReadonlyMap<number, TerritoryLabel>,
): CustomerParts {
    const ids = [...new Set([...plans, ...memberships].map(row => row.territoryId))];
    const parts = ids.flatMap(id => {
        const territory = territories.get(id);
        if (!territory) return [];
        const own = plans.filter(p => p.territoryId === id);
        const member = memberships.filter(m => m.territoryId === id);
        const wanted = member.map(m => memberRange(m, period));
        const counted = own.filter(p => p.state === 'counted');
        return [
            {
                territoryId: String(id),
                territoryName: territory.name,
                territoryType: territory.type,
                channelName: territory.channelName,
                amount: counted.length ? counted.reduce((sum, p) => sum + p.amount, 0) : null,
                uncoveredMonths: uncoveredMonths(period, wanted, countedRanges(own)),
                plans: [...own]
                    .sort((a, b) => a.periodStart.localeCompare(b.periodStart))
                    .map(p => ({
                        planId: String(p.planId),
                        number: p.number,
                        periodStart: p.periodStart,
                        periodEnd: p.periodEnd,
                        amount: p.state === 'draft' ? null : p.amount,
                        state: p.state,
                    })),
            },
        ];
    });
    parts.sort(
        (a, b) =>
            Number(b.territoryType === 'primary') - Number(a.territoryType === 'primary') ||
            a.territoryName.localeCompare(b.territoryName),
    );
    const primary = new Set(
        parts.filter(p => p.territoryType === 'primary').map(p => Number(p.territoryId)),
    );
    return {
        parts,
        uncoveredMonths: primary.size
            ? uncoveredMonths(
                  period,
                  [period],
                  countedRanges(plans.filter(p => primary.has(p.territoryId))),
              )
            : [],
    };
}
