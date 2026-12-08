import { Injectable } from '@nestjs/common';
import {
    EntityNotFoundError,
    RequestContext,
    TransactionalConnection,
    UserInputError,
} from '@vendure/core';
import { QueryTooLargeError } from 'shared';
import {
    newSliceCallBudget,
    type ActiveUnitCountRow,
    type ActivitySplit,
} from '@mivend/plugin-analytics';

import { CountFactService } from './count-fact.service';
import { COUNT_UNIT } from './count-kpi';
import {
    CountSplitNamesService,
    MAX_SPLIT_VALUES,
    type CountSplitKind,
} from './count-split-names.service';
import { SalesPlan } from './entities/sales-plan.entity';
import { SalesPlanLine } from './entities/sales-plan-line.entity';
import { SalesPlanLinesService } from './sales-plan-lines.service';

export interface CountSplitRowDto {
    valueId: string | null;
    name: string;
    activeUnits: number;
}

export interface CountSplitDto {
    unavailableReason: string | null;
    rows: CountSplitRowDto[];
}

const DIMENSION: Record<CountSplitKind, ActivitySplit> = {
    brand: 'MANUFACTURER',
    productCategory: 'PRODUCT_CATEGORY',
    manager: 'COUNTERPARTY_MANAGER',
};

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

const none = (unavailableReason: string): CountSplitDto => ({ unavailableReason, rows: [] });

// The fact of a count KPI of one month split by a dimension: the same customers, filters, threshold and limits as the
// count fact, one analytics call. The rows overlap (a customer sits in several values), so they are never added up.
@Injectable()
export class CountSplitService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly lines: SalesPlanLinesService,
        private readonly counts: CountFactService,
        private readonly names: CountSplitNamesService,
    ) {}

    async split(
        ctx: RequestContext,
        input: {
            planId: number;
            lineId: number;
            kpiCode: string;
            month: string;
            by: CountSplitKind;
            mayReadFact: boolean;
        },
    ): Promise<CountSplitDto> {
        const { planId, lineId, kpiCode, month, by } = input;
        if (!MONTH.test(month)) throw new UserInputError('The month is YYYY-MM');
        const line = await this.connection
            .getRepository(ctx, SalesPlanLine)
            .findOneBy({ id: lineId });
        const view = line ? await this.lines.visibleLines(ctx, line.versionId) : null;
        if (!line || !view || view.version.planId !== planId || line.metric !== kpiCode) {
            throw new EntityNotFoundError('SalesPlanLine', String(lineId));
        }
        const { version, shown } = view;
        if (!shown.some(l => l.id === lineId))
            throw new EntityNotFoundError('SalesPlanLine', String(lineId));
        if (!input.mayReadFact) return none('no analytics right');
        if (version.snapshot?.kpis[kpiCode]?.unit !== COUNT_UNIT) return none('no fact source');
        const plan = await this.connection
            .getRepository(ctx, SalesPlan)
            .findOneByOrFail({ id: planId });
        const asked = { month, by: DIMENSION[by], rows: [] as ActiveUnitCountRow[] };
        const outcome = (
            await this.counts.read(ctx, {
                version,
                plan,
                code: kpiCode,
                lines: shown.filter(l => l.metric === kpiCode),
                read: { budget: newSliceCallBudget(), scope: null },
                split: asked,
            })
        )(lineId);
        if (outcome.fact === null) return none(outcome.reason ?? 'analytics unavailable');
        return this.named(ctx, by, asked.rows);
    }

    private async named(
        ctx: RequestContext,
        by: CountSplitKind,
        found: readonly ActiveUnitCountRow[],
    ): Promise<CountSplitDto> {
        const counts = new Map<string, number>();
        for (const row of found)
            counts.set(row.dimensionId, (counts.get(row.dimensionId) ?? 0) + row.activeUnits);
        const ids = [...counts.keys()].filter(id => id !== '');
        if (ids.length > MAX_SPLIT_VALUES) return none('fact request too large');
        let names: Map<string, string>;
        try {
            names = await this.names.of(ctx, by, ids);
        } catch (error) {
            if (error instanceof QueryTooLargeError) return none('fact request too large');
            throw error;
        }
        const rows = [...counts].map(([id, activeUnits]) => ({
            valueId: id === '' ? null : id,
            name: id === '' ? '' : (names.get(id) ?? id),
            activeUnits,
        }));
        rows.sort((a, b) => b.activeUnits - a.activeUnits || a.name.localeCompare(b.name));
        return { unavailableReason: null, rows };
    }
}
