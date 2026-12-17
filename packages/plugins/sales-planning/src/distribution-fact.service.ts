import { Injectable } from '@nestjs/common';
import type { RequestContext } from '@vendure/core';
import { QueryTooLargeError } from 'shared';
import {
    CustomerBaseAnalyticsService,
    MAX_UNIT_IDS,
    OrderSliceAnalyticsService,
    noUnitFilters,
    type ActiveUnitCountRow,
} from '@mivend/plugin-analytics';

import { CountFactMembersService } from './count-fact-members.service';
import {
    activePartners,
    countedDay,
    flatIds,
    lastDayOf,
    thresholdText,
    type PartnerSet,
    type SetRun,
} from './count-fact-plan';
import { parseDistributionSubject } from './distribution-plan-rules';
import type { SalesPlanLine } from './entities/sales-plan-line.entity';
import type { SalesPlanVersion } from './entities/sales-plan-version.entity';
import type { SalesPlan } from './entities/sales-plan.entity';
import { noFact, type FactOutcome, type Outcomes } from './kpi-fact-outcome';
import type { SplitRead } from './kpi-fact-source.service';
import { businessTimeZone, periodBounds } from './sales-plan-period';
import { TerritoryRangeRowsService } from './territory-range-rows.service';

const RUN_ID = 'p';

const today = (timeZone: string): string =>
    new Intl.DateTimeFormat('en-CA', { timeZone }).format(new Date());

const failed = (reason: string): FactOutcome => ({ fact: null, reason, outside: null });

// The fact of a distribution line: partners of the territory with a purchase of the brand in the plan month, counted by the
// count source of the territory plans on the territory members of the counted day; a figure it cannot give is null with a reason.
@Injectable()
export class DistributionFactService {
    constructor(
        private readonly slices: OrderSliceAnalyticsService,
        private readonly base: CustomerBaseAnalyticsService,
        private readonly members: CountFactMembersService,
        private readonly ranges: TerritoryRangeRowsService,
    ) {}

    async read(
        ctx: RequestContext,
        input: {
            version: SalesPlanVersion;
            plan: SalesPlan;
            code: string;
            lines: readonly SalesPlanLine[];
            read: SplitRead;
        },
    ): Promise<Outcomes> {
        const { version, plan, code, lines, read } = input;
        const kpi = version.snapshot?.kpis[code];
        if (!kpi) return noFact('no fact source');
        const timeZone = businessTimeZone();
        const month = plan.periodStart.slice(0, 7);
        const now = today(timeZone);
        if (`${month}-01` > now) return noFact('period not started');
        const day = countedDay(month, now);
        const threshold = thresholdText(kpi.count?.thresholdAmount ?? null);
        const bounds = periodBounds(`${month}-01`, lastDayOf(month), timeZone);
        read.scope ??= this.slices.visibleScope(ctx);
        const visible = (await read.scope).visible;
        const byTerritory = new Map<number, Promise<PartnerSet[] | string>>();
        const outcomes = new Map<number, FactOutcome>();
        for (const line of lines) {
            const subject = parseDistributionSubject(line.subjectId);
            if (!subject) {
                outcomes.set(line.id as number, failed('no customer set'));
                continue;
            }
            if (!byTerritory.has(subject.territoryId)) {
                byTerritory.set(
                    subject.territoryId,
                    this.partnersOf(ctx, plan, subject.territoryId, day),
                );
            }
            const sets = await byTerritory.get(subject.territoryId)!;
            if (typeof sets === 'string') {
                outcomes.set(line.id as number, failed(sets));
                continue;
            }
            const ids = flatIds(sets);
            if (visible && ids.some(id => !visible.has(id))) {
                outcomes.set(line.id as number, failed('customers hidden'));
                continue;
            }
            const counted = (fact: number): FactOutcome => ({
                fact,
                reason: null,
                outside: null,
                count: {
                    month,
                    months: [{ month, fact, base: sets.length, unavailableReason: null }],
                },
            });
            if (ids.length === 0) {
                outcomes.set(line.id as number, counted(0));
                continue;
            }
            if (ids.length > MAX_UNIT_IDS || read.budget.remaining < 1) {
                if (read.budget.remaining < 1) read.budget.exceeded = true;
                outcomes.set(line.id as number, failed('fact request too large'));
                continue;
            }
            read.budget.remaining -= 1;
            const answer = await this.base.countActiveUnits({
                from: bounds.from,
                to: bounds.to,
                timeZone,
                threshold,
                filters: { ...noUnitFilters(), manufacturerIds: [subject.brandErpId] },
                sets: sets.map((set, index) => ({ setId: `${RUN_ID}.${index}`, unitIds: set.ids })),
            });
            if (answer.outcome !== 'OK') {
                outcomes.set(
                    line.id as number,
                    failed(
                        answer.outcome === 'TOO_LARGE'
                            ? 'fact request too large'
                            : 'analytics unavailable',
                    ),
                );
                continue;
            }
            outcomes.set(line.id as number, counted(activeOf(answer.rows, sets, month)));
        }
        return lineId => outcomes.get(lineId) ?? failed('no customer set');
    }

    // The partners of a primary territory on the counted day; a reason when they cannot be counted safely.
    private async partnersOf(
        ctx: RequestContext,
        plan: SalesPlan,
        territoryId: number,
        day: string,
    ): Promise<PartnerSet[] | string> {
        try {
            const byDay = await this.members.onDays(ctx, territoryId, [day]);
            if (!byDay) return 'no customer set';
            const sets = byDay.get(day) ?? [];
            const found = await this.ranges.rangesFor(
                ctx,
                territoryId,
                sets.map(set => set.partner),
                { from: plan.periodStart, to: plan.periodEnd },
            );
            return found && found.rows.length > 0 ? 'product range not counted' : sets;
        } catch (error) {
            if (error instanceof QueryTooLargeError) return 'fact request too large';
            throw error;
        }
    }
}

// A partner is active when one of its counterparties is.
function activeOf(
    rows: readonly ActiveUnitCountRow[],
    sets: readonly PartnerSet[],
    month: string,
): number {
    const run: SetRun = {
        setId: RUN_ID,
        sets: [...sets],
        members: flatIds(sets),
        months: [month],
    };
    return activePartners(rows, run, month);
}
