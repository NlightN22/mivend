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
import { assertSetsApproved } from './slice-set-state';
import { MAX_KPI_FILTERS, assertWindow, resolveCode } from './kpi-rules';
import { measureOf } from './kpi-measure';
import { kpiSemantics, type KpiSemanticsInput } from './kpi-semantics';
import type { KpiCountParams, SliceDimension } from './types';

export interface SalesPlanKpiInput extends KpiSemanticsInput {
    code?: string | null;
    name: string;
    unit?: string | null;
    additive: boolean;
    factSource?: string | null;
    filters?: Array<{ setCode: string }> | null;
    // Count KPIs only: minor units; empty = any positive net shipment.
    countThresholdAmount?: number | null;
    // Count KPIs only: counterparty (default) or delivery-point.
    countingUnit?: string | null;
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
    count: KpiCountParams | null;
    active: boolean;
    definitionVersion: number;
    timeSemantics: string;
    attributionPolicy: string;
    supportedDimensions: string[];
}

const KPI_CEILING = 1_000;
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
        const code = await resolveCode(
            input.code,
            input.name.trim(),
            'KPI',
            async candidate =>
                !!(await this.connection
                    .getRepository(ctx, SalesPlanMetric)
                    .findOneBy({ code: candidate })),
        );
        return withAggregateLock(this.connection, ctx, kpiLockKey(code), async txCtx => {
            const repo = this.connection.getRepository(txCtx, SalesPlanMetric);
            if (await repo.findOneBy({ code })) {
                throw new UserInputError('A KPI with this code already exists');
            }
            const fields = await this.fields(txCtx, input);
            const saved = await repo.save(
                new SalesPlanMetric({
                    code,
                    ...fields,
                    ...kpiSemantics(input),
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
            const fields = await this.fields(txCtx, input);
            if (fields.unit !== row.unit) {
                throw new UserInputError('The unit of a KPI does not change');
            }
            Object.assign(row, fields, kpiSemantics(input, row));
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

    private async fields(
        ctx: RequestContext,
        input: SalesPlanKpiInput,
    ): Promise<
        Pick<
            SalesPlanMetric,
            | 'name'
            | 'unit'
            | 'additive'
            | 'factSource'
            | 'countParams'
            | 'factFilters'
            | 'validFrom'
            | 'validTo'
        >
    > {
        const name = input.name.trim();
        if (!name) throw new UserInputError('A KPI needs a name');
        const measure = measureOf(input);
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
        assertSetsApproved(sets);
        if (new Set(sets.map(set => set.dimension)).size !== sets.length) {
            throw new UserInputError('One slice set per dimension');
        }
        const validFrom = day(input.validFrom);
        const validTo = day(input.validTo);
        assertWindow(validFrom, validTo);
        return {
            name,
            ...measure,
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
        const filtersOf = (row: SalesPlanMetric): SalesPlanKpiDto['filters'] =>
            row.factFilters.flatMap(filter => {
                const set = byCode.get(filter.setCode);
                return set
                    ? [{ dimension: set.dimension, setCode: set.code, setName: set.name }]
                    : [];
            });
        return rows.map(row => ({
            code: row.code,
            name: row.name,
            unit: row.unit,
            additive: row.additive,
            factSource: row.factSource,
            factAvailable: row.factSource !== null,
            count: row.countParams,
            filters: filtersOf(row),
            validFrom: asDate(row.validFrom),
            validTo: asDate(row.validTo),
            active: row.active,
            definitionVersion: row.definitionVersion,
            timeSemantics: row.timeSemantics,
            attributionPolicy: row.attributionPolicy,
            supportedDimensions: row.supportedDimensions,
        }));
    }
}

export const kpiLockKey = (code: string): string => `sales-kpi:${code}`;
