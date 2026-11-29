import { Injectable } from '@nestjs/common';
import {
    EntityNotFoundError,
    RequestContext,
    TransactionalConnection,
    UserInputError,
} from '@vendure/core';
import { findBounded, getManyBounded, withAggregateLock } from 'shared';
import { In } from 'typeorm';

import { SalesPlanMetric } from './entities/sales-plan-metric.entity';
import { SalesSliceSet } from './entities/sales-slice-set.entity';
import { SalesSliceSetMember } from './entities/sales-slice-set-member.entity';
import {
    MAX_KPI_FILTERS,
    SUPPORTED_FACT_SOURCES,
    SUPPORTED_UNITS,
    assertCode,
    assertWindow,
    overlaps,
} from './kpi-rules';
import type { FrozenKpi, SliceDimension } from './types';

export interface SalesPlanKpiInput {
    code: string;
    name: string;
    unit?: string | null;
    additive: boolean;
    factSource?: string | null;
    filters?: Array<{ setCode: string }> | null;
    validFrom?: Date | null;
    validTo?: Date | null;
}

export interface SalesPlanKpiDto {
    code: string;
    name: string;
    unit: string;
    additive: boolean;
    factSource: string | null;
    factAvailable: boolean;
    filters: Array<{ dimension: SliceDimension; setCode: string; setName: string }>;
    validFrom: Date | null;
    validTo: Date | null;
    active: boolean;
    definitionVersion: number;
}

const KPI_CEILING = 1_000;
const MEMBER_CEILING = 10_000;
const MAX_PLAN_KPIS = 20;
const day = (value: Date | null | undefined): string | null =>
    value ? value.toISOString().slice(0, 10) : null;
const asDate = (value: string | null): Date | null =>
    value ? new Date(`${value}T00:00:00.000Z`) : null;

// KPIs are data: defined and changed in settings, frozen into a plan version when the plan is created.
@Injectable()
export class SalesPlanKpiService {
    constructor(private readonly connection: TransactionalConnection) {}

    async list(
        ctx: RequestContext,
        options: { includeInactive?: boolean | null; search?: string | null },
    ): Promise<SalesPlanKpiDto[]> {
        const qb = this.connection.getRepository(ctx, SalesPlanMetric).createQueryBuilder('k');
        if (!options.includeInactive) qb.andWhere('k.active = true');
        const term = options.search?.trim();
        if (term) {
            qb.andWhere("(k.name ILIKE :term ESCAPE '\\' OR k.code ILIKE :term ESCAPE '\\')", {
                term: `%${term.replace(/[\\%_]/g, '\\$&')}%`,
            });
        }
        const rows = await getManyBounded(qb.orderBy('k.name', 'ASC'), KPI_CEILING);
        return this.toDtos(ctx, rows);
    }

    async create(ctx: RequestContext, input: SalesPlanKpiInput): Promise<SalesPlanKpiDto> {
        assertCode(input.code, 'KPI');
        return withAggregateLock(this.connection, ctx, kpiLockKey(input.code), async txCtx => {
            const repo = this.connection.getRepository(txCtx, SalesPlanMetric);
            if (await repo.findOneBy({ code: input.code })) {
                throw new UserInputError('A KPI with this code already exists');
            }
            const fields = await this.fields(txCtx, input);
            const saved = await repo.save(
                new SalesPlanMetric({
                    code: input.code,
                    ...fields,
                    active: true,
                    definitionVersion: 1,
                }),
            );
            return (await this.toDtos(txCtx, [saved]))[0];
        });
    }

    // An edit bumps the definition version; plans already created keep the definition they froze.
    async update(
        ctx: RequestContext,
        code: string,
        input: SalesPlanKpiInput,
    ): Promise<SalesPlanKpiDto> {
        return withAggregateLock(this.connection, ctx, kpiLockKey(code), async txCtx => {
            const repo = this.connection.getRepository(txCtx, SalesPlanMetric);
            const row = await this.row(txCtx, code);
            Object.assign(row, await this.fields(txCtx, input));
            row.definitionVersion += 1;
            return (await this.toDtos(txCtx, [await repo.save(row)]))[0];
        });
    }

    async setActive(ctx: RequestContext, code: string, active: boolean): Promise<SalesPlanKpiDto> {
        return withAggregateLock(this.connection, ctx, kpiLockKey(code), async txCtx => {
            const row = await this.row(txCtx, code);
            row.active = active;
            row.definitionVersion += 1;
            const saved = await this.connection.getRepository(txCtx, SalesPlanMetric).save(row);
            return (await this.toDtos(txCtx, [saved]))[0];
        });
    }

    // The KPIs a plan picks, with the members of their sets valid in the plan period, as the version will keep them.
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
        const rows = await findBounded(
            this.connection.getRepository(ctx, SalesPlanMetric),
            { where: { code: In(wanted) } },
            wanted.length,
        );
        const frozen: Record<string, FrozenKpi> = {};
        for (const code of wanted) {
            const kpi = rows.find(row => row.code === code);
            if (
                !kpi ||
                !kpi.active ||
                !overlaps(kpi.validFrom, kpi.validTo, periodStart, periodEnd)
            ) {
                throw new UserInputError(`The KPI ${code} is not available for this period`);
            }
            frozen[code] = {
                name: kpi.name,
                unit: kpi.unit,
                additive: kpi.additive,
                factSource: kpi.factSource,
                definitionVersion: kpi.definitionVersion,
                filters: await this.frozenFilters(ctx, kpi.factFilters, periodStart, periodEnd),
            };
        }
        return frozen;
    }

    private async frozenFilters(
        ctx: RequestContext,
        filters: ReadonlyArray<{ setCode: string }>,
        periodStart: string,
        periodEnd: string,
    ): Promise<FrozenKpi['filters']> {
        const result: FrozenKpi['filters'] = [];
        for (const { setCode } of filters) {
            const set = await this.connection
                .getRepository(ctx, SalesSliceSet)
                .findOneBy({ code: setCode });
            if (!set) throw new UserInputError(`The slice set ${setCode} no longer exists`);
            const members = await getManyBounded(
                this.connection
                    .getRepository(ctx, SalesSliceSetMember)
                    .createQueryBuilder('m')
                    .where('m.setId = :setId', { setId: set.id })
                    .andWhere(
                        'm.validFrom <= :end AND (m.validTo IS NULL OR m.validTo >= :start)',
                        {
                            start: periodStart,
                            end: periodEnd,
                        },
                    )
                    .orderBy('m.subjectId', 'ASC'),
                MEMBER_CEILING,
            );
            result.push({
                dimension: set.dimension,
                setCode: set.code,
                setName: set.name,
                members: [...new Set(members.map(member => member.subjectId))],
            });
        }
        return result;
    }

    private async fields(
        ctx: RequestContext,
        input: SalesPlanKpiInput,
    ): Promise<
        Pick<
            SalesPlanMetric,
            'name' | 'unit' | 'additive' | 'factSource' | 'factFilters' | 'validFrom' | 'validTo'
        >
    > {
        const name = input.name.trim();
        if (!name) throw new UserInputError('A KPI needs a name');
        const unit = input.unit ?? 'money';
        if (!(SUPPORTED_UNITS as readonly string[]).includes(unit)) {
            throw new UserInputError('Only money KPIs are supported yet');
        }
        const factSource = input.factSource ?? null;
        if (
            factSource !== null &&
            !(SUPPORTED_FACT_SOURCES as readonly string[]).includes(factSource)
        ) {
            throw new UserInputError(`Unknown fact source ${factSource}`);
        }
        const codes = [...new Set((input.filters ?? []).map(filter => filter.setCode))];
        if (codes.length > MAX_KPI_FILTERS)
            throw new UserInputError(`At most ${MAX_KPI_FILTERS} slice sets`);
        const sets = codes.length
            ? await findBounded(
                  this.connection.getRepository(ctx, SalesSliceSet),
                  { where: { code: In(codes) } },
                  codes.length,
              )
            : [];
        if (sets.length !== codes.length) throw new UserInputError('Unknown slice set');
        if (new Set(sets.map(set => set.dimension)).size !== sets.length) {
            throw new UserInputError('One slice set per dimension');
        }
        const validFrom = day(input.validFrom);
        const validTo = day(input.validTo);
        assertWindow(validFrom, validTo);
        return {
            name,
            unit,
            additive: input.additive,
            factSource,
            factFilters: codes.map(setCode => ({ setCode })),
            validFrom,
            validTo,
        };
    }

    private async row(ctx: RequestContext, code: string): Promise<SalesPlanMetric> {
        const row = await this.connection.getRepository(ctx, SalesPlanMetric).findOneBy({ code });
        if (!row) throw new EntityNotFoundError('SalesPlanKpi', code);
        return row;
    }

    private async toDtos(
        ctx: RequestContext,
        rows: readonly SalesPlanMetric[],
    ): Promise<SalesPlanKpiDto[]> {
        const codes = [
            ...new Set(rows.flatMap(row => row.factFilters.map(filter => filter.setCode))),
        ];
        const sets = codes.length
            ? await findBounded(
                  this.connection.getRepository(ctx, SalesSliceSet),
                  { where: { code: In(codes) } },
                  codes.length,
              )
            : [];
        const byCode = new Map(sets.map(set => [set.code, set]));
        return rows.map(row => ({
            code: row.code,
            name: row.name,
            unit: row.unit,
            additive: row.additive,
            factSource: row.factSource,
            factAvailable: row.factSource !== null,
            filters: row.factFilters.flatMap(filter => {
                const set = byCode.get(filter.setCode);
                return set
                    ? [{ dimension: set.dimension, setCode: set.code, setName: set.name }]
                    : [];
            }),
            validFrom: asDate(row.validFrom),
            validTo: asDate(row.validTo),
            active: row.active,
            definitionVersion: row.definitionVersion,
        }));
    }
}

export const kpiLockKey = (code: string): string => `sales-kpi:${code}`;
