import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection, UserInputError } from '@vendure/core';
import {
    QueryTooLargeError,
    findBounded,
    getManyBounded,
    withAggregateLock,
    RULE_HISTORY_CEILING,
} from 'shared';
import { In } from 'typeorm';

import { SalesPlanMetric } from './entities/sales-plan-metric.entity';
import { SalesSliceSet } from './entities/sales-slice-set.entity';
import { assertSetsApproved } from './slice-set-state';
import { SalesSliceSetMember } from './entities/sales-slice-set-member.entity';
import { SalesSliceSetRule } from './entities/sales-slice-set-rule.entity';
import {
    MAX_FROZEN_MEMBER_IDS,
    MAX_PLAN_MONTHS,
    frozenSetIds,
    monthBounds,
    monthsOf,
    overlaps,
} from './kpi-rules';
import { setLockKey } from './slice-set.service';
import type { FrozenKpi, FrozenRule, FrozenSet } from './types';

export interface FrozenPlanKpis {
    kpis: Record<string, FrozenKpi>;
    sets: Record<string, FrozenSet>;
}

const TOO_LARGE_MESSAGE = 'The slice sets are too large for this period';
const MAX_PLAN_KPIS = 20;

// Freezes the KPIs a plan picks, with the members of their slice sets for each month of the period.
@Injectable()
export class SalesPlanKpiFreezeService {
    constructor(private readonly connection: TransactionalConnection) {}

    // The KPIs a plan picks, with the members of their sets valid in each month of the plan period, as the version keeps
    // them. The sets are locked in id order, so a KPI with several sets freezes one consistent state and two plans cannot deadlock.
    async freeze(
        ctx: RequestContext,
        codes: readonly string[],
        periodStart: string,
        periodEnd: string,
    ): Promise<FrozenPlanKpis> {
        const wanted = [...new Set(codes)];
        if (wanted.length === 0 || wanted.length > MAX_PLAN_KPIS) {
            throw new UserInputError(`Pick 1 to ${MAX_PLAN_KPIS} KPIs`);
        }
        const months = monthsOf(periodStart, periodEnd);
        if (months.length > MAX_PLAN_MONTHS) {
            throw new UserInputError(`A plan covers at most ${MAX_PLAN_MONTHS} months`);
        }
        return this.connection.withTransaction(ctx, async txCtx => {
            const rows = await findBounded(
                this.connection.getRepository(txCtx, SalesPlanMetric),
                { where: { code: In(wanted) } },
                wanted.length,
            );
            for (const code of wanted) {
                const kpi = rows.find(row => row.code === code);
                if (
                    !kpi ||
                    !kpi.active ||
                    !overlaps(kpi.validFrom, kpi.validTo, periodStart, periodEnd)
                ) {
                    throw new UserInputError(`The KPI ${code} is not available for this period`);
                }
            }
            const setCodes = [
                ...new Set(rows.flatMap(row => row.factFilters.map(filter => filter.setCode))),
            ];
            const sets = setCodes.length
                ? await findBounded(
                      this.connection.getRepository(txCtx, SalesSliceSet),
                      { where: { code: In(setCodes) } },
                      setCodes.length,
                  )
                : [];
            if (sets.length !== setCodes.length)
                throw new UserInputError('A slice set of the KPI no longer exists');
            assertSetsApproved(sets);
            for (const set of [...sets].sort((a, b) => (a.id as number) - (b.id as number))) {
                await withAggregateLock(
                    this.connection,
                    txCtx,
                    setLockKey(set.id as number),
                    async () => undefined,
                );
            }
            const membersOf = new Map<string, SalesSliceSetMember[]>();
            for (const set of sets.filter(s => s.dimension !== 'product')) {
                membersOf.set(
                    set.code,
                    await this.members(txCtx, set.id as number, periodStart, periodEnd),
                );
            }
            const frozenSets: Record<string, FrozenSet> = {};
            for (const set of sets) {
                frozenSets[set.code] = {
                    dimension: set.dimension,
                    name: set.name,
                    runs:
                        set.dimension === 'product'
                            ? []
                            : runsOf(membersOf.get(set.code) ?? [], months),
                    ...(set.dimension === 'product'
                        ? {
                              rules: await this.rules(
                                  txCtx,
                                  set.id as number,
                                  periodStart,
                                  periodEnd,
                              ),
                          }
                        : {}),
                };
            }
            if (frozenSetIds(frozenSets) > MAX_FROZEN_MEMBER_IDS) {
                throw new UserInputError(TOO_LARGE_MESSAGE);
            }
            const kpis: Record<string, FrozenKpi> = {};
            for (const kpi of wanted.map(
                code => rows.find(row => row.code === code) as SalesPlanMetric,
            )) {
                kpis[kpi.code] = {
                    name: kpi.name,
                    unit: kpi.unit,
                    additive: kpi.additive,
                    factSource: kpi.factSource,
                    definitionVersion: kpi.definitionVersion,
                    filters: kpi.factFilters.map(({ setCode }) => ({ setCode })),
                    ...(kpi.countParams ? { count: kpi.countParams } : {}),
                };
            }
            return { kpis, sets: frozenSets };
        });
    }

    // The rules that apply on some day of the period; the definition is frozen, not the products it matches.
    private async rules(
        ctx: RequestContext,
        setId: number,
        periodStart: string,
        periodEnd: string,
    ): Promise<FrozenRule[]> {
        const rows = await getManyBounded(
            this.connection
                .getRepository(ctx, SalesSliceSetRule)
                .createQueryBuilder('r')
                .where('r.setId = :setId', { setId })
                .andWhere(
                    'r.validFrom <= :end AND (r.validTo IS NULL OR (r.validTo > :start AND r.validTo > r.validFrom))',
                    { start: periodStart, end: periodEnd },
                )
                .orderBy('r.validFrom', 'ASC')
                .addOrderBy('r.id', 'ASC'),
            RULE_HISTORY_CEILING,
        );
        return rows.map(({ uuid, exclude, validFrom, validTo, filter }) => ({
            uuid,
            exclude,
            validFrom,
            validTo,
            filter,
        }));
    }

    // A set with more member rows in the period than a plan may store is a domain error, not the generic bound.
    private async members(
        ctx: RequestContext,
        setId: number,
        periodStart: string,
        periodEnd: string,
    ): Promise<SalesSliceSetMember[]> {
        try {
            return await getManyBounded(
                this.connection
                    .getRepository(ctx, SalesSliceSetMember)
                    .createQueryBuilder('m')
                    .where('m.setId = :setId', { setId })
                    .andWhere(
                        'm.validFrom <= :end AND (m.validTo IS NULL OR m.validTo >= :start)',
                        { start: periodStart, end: periodEnd },
                    )
                    .orderBy('m.subjectId', 'ASC'),
                MAX_FROZEN_MEMBER_IDS,
            );
        } catch (error) {
            if (error instanceof QueryTooLargeError) {
                throw new UserInputError(TOO_LARGE_MESSAGE);
            }
            throw error;
        }
    }
}

// Members are month-aligned, so a member overlapping a month is valid in all of it; months with the same members form one run.
export function runsOf(
    rows: readonly SalesSliceSetMember[],
    months: readonly string[],
): FrozenSet['runs'] {
    const runs: FrozenSet['runs'] = [];
    for (const month of months) {
        const bounds = monthBounds(month);
        const members = [
            ...new Set(
                rows
                    .filter(row => overlaps(row.validFrom, row.validTo, bounds.from, bounds.to))
                    .map(row => row.subjectId),
            ),
        ].sort();
        const last = runs[runs.length - 1];
        if (last && last.members.join('\u0000') === members.join('\u0000')) last.to = month;
        else runs.push({ from: month, to: month, members });
    }
    return runs;
}
