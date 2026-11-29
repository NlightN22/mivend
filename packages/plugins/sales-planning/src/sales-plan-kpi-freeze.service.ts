import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection, UserInputError } from '@vendure/core';
import { findBounded, getManyBounded, withAggregateLock } from 'shared';
import { In } from 'typeorm';

import { SalesPlanMetric } from './entities/sales-plan-metric.entity';
import { SalesSliceSet } from './entities/sales-slice-set.entity';
import { SalesSliceSetMember } from './entities/sales-slice-set-member.entity';
import { MAX_PLAN_MONTHS, monthBounds, monthsOf, overlaps } from './kpi-rules';
import { setLockKey } from './slice-set.service';
import type { FrozenKpi } from './types';

const MEMBER_CEILING = 10_000;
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
    ): Promise<Record<string, FrozenKpi>> {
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
            const byCode = new Map(sets.map(set => [set.code, set]));
            for (const set of [...sets].sort((a, b) => (a.id as number) - (b.id as number))) {
                await withAggregateLock(
                    this.connection,
                    txCtx,
                    setLockKey(set.id as number),
                    async () => undefined,
                );
            }
            const membersOf = new Map<string, SalesSliceSetMember[]>();
            for (const set of sets) {
                membersOf.set(
                    set.code,
                    await this.members(txCtx, set.id as number, periodStart, periodEnd),
                );
            }
            const frozen: Record<string, FrozenKpi> = {};
            for (const kpi of wanted.map(
                code => rows.find(row => row.code === code) as SalesPlanMetric,
            )) {
                frozen[kpi.code] = {
                    name: kpi.name,
                    unit: kpi.unit,
                    additive: kpi.additive,
                    factSource: kpi.factSource,
                    definitionVersion: kpi.definitionVersion,
                    filters: kpi.factFilters.map(({ setCode }) => {
                        const set = byCode.get(setCode) as SalesSliceSet;
                        return {
                            dimension: set.dimension,
                            setCode: set.code,
                            setName: set.name,
                            months: months.map(month => ({
                                month,
                                members: membersInMonth(membersOf.get(setCode) ?? [], month),
                            })),
                        };
                    }),
                };
            }
            return frozen;
        });
    }

    private members(
        ctx: RequestContext,
        setId: number,
        periodStart: string,
        periodEnd: string,
    ): Promise<SalesSliceSetMember[]> {
        return getManyBounded(
            this.connection
                .getRepository(ctx, SalesSliceSetMember)
                .createQueryBuilder('m')
                .where('m.setId = :setId', { setId })
                .andWhere('m.validFrom <= :end AND (m.validTo IS NULL OR m.validTo >= :start)', {
                    start: periodStart,
                    end: periodEnd,
                })
                .orderBy('m.subjectId', 'ASC'),
            MEMBER_CEILING,
        );
    }
}

// Members are month-aligned, so a member overlapping a month is valid in all of it.
function membersInMonth(rows: readonly SalesSliceSetMember[], month: string): string[] {
    const bounds = monthBounds(month);
    return [
        ...new Set(
            rows
                .filter(row => overlaps(row.validFrom, row.validTo, bounds.from, bounds.to))
                .map(row => row.subjectId),
        ),
    ].sort();
}
