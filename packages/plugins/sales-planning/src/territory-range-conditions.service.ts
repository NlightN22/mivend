import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import {
    compileSelection,
    ctxQueryBounded,
    effectiveRangeCte,
    findBounded,
    MAX_CONDITIONS_PER_LIST,
    QueryTooLargeError,
    SqlParams,
} from 'shared';

import { SalesPlanVersionRule } from './entities/sales-plan-version-rule.entity';
import { localDayStart } from './sales-plan-period';
import { dayAfter, windowsByCustomer } from './territory-range-split';
import type { FrozenRangeRow, RangeWindow } from './territory-range-split';
import { clipRows, matchingCustomers } from './territory-range-verify';
import type { DayInterval, EvaluatedRow } from './territory-range-verify';
import type { FrozenRule } from './types';

const MAX_EVALUATED_ROWS = 50_000;
const MAX_VERSION_RULES = 1_000;

export interface RangeSegment {
    versionId: number;
    rows: readonly FrozenRangeRow[];
    // Both ends are dates, the end inclusive.
    segment: { from: string; to: string };
    timeZone: string;
}

// The conditions of the frozen territory rules in place of the saved product ids, only where they still give that range
// (docs/product-selection.md, "Territory facts").
@Injectable()
export class TerritoryRangeConditionsService {
    constructor(private readonly connection: TransactionalConnection) {}

    // Null when no customer's range can be sent as conditions; whatever cannot stays as the saved ids.
    async windows(
        ctx: RequestContext,
        { versionId, rows, segment, timeZone }: RangeSegment,
    ): Promise<Map<string, RangeWindow[]> | null> {
        const days = { from: segment.from, to: dayAfter(segment.to) };
        const clipped = clipRows(rows, days);
        const conditions = new Map<string, RangeWindow[]>();
        const sent = new Set<string>();
        for (const territoryId of new Set(clipped.map(row => row.productTerritoryId))) {
            const own = clipped.filter(row => row.productTerritoryId === territoryId);
            const found = await this.territory(ctx, versionId, territoryId, own, days, timeZone);
            for (const [customer, windows] of found) {
                conditions.set(customer, [...(conditions.get(customer) ?? []), ...windows]);
                sent.add(`${territoryId}|${customer}`);
            }
        }
        if (sent.size === 0) return null;
        const rest = clipped.filter(
            row => !sent.has(`${row.productTerritoryId}|${row.customerErpId}`),
        );
        const out = windowsByCustomer(rest, segment, timeZone);
        for (const [customer, windows] of conditions)
            out.set(customer, [...(out.get(customer) ?? []), ...united(windows)]);
        return out;
    }

    private async territory(
        ctx: RequestContext,
        versionId: number,
        territoryId: number,
        saved: readonly FrozenRangeRow[],
        days: DayInterval,
        timeZone: string,
    ): Promise<Map<string, RangeWindow[]>> {
        const out = new Map<string, RangeWindow[]>();
        let rules: FrozenRule[];
        let evaluated: EvaluatedRow[];
        try {
            rules = (
                await findBounded(
                    this.connection.getRepository(ctx, SalesPlanVersionRule),
                    { where: { versionId, productTerritoryId: territoryId }, order: { id: 'ASC' } },
                    MAX_VERSION_RULES,
                )
            ).map(r => ({
                uuid: r.ruleUuid,
                exclude: r.exclude,
                validFrom: r.validFrom,
                validTo: r.validTo,
                filter: r.filter as FrozenRule['filter'],
            }));
            if (rules.length === 0) return out;
            evaluated = await this.evaluate(ctx, rules, days);
        } catch (error) {
            if (error instanceof QueryTooLargeError) return out;
            throw error;
        }
        const compiled = new Map<string, Promise<RangeWindow[] | null>>();
        const compile = (part: DayInterval): Promise<RangeWindow[] | null> => {
            const key = `${part.from}|${part.to}`;
            let value = compiled.get(key);
            if (!value) compiled.set(key, (value = this.compile(ctx, rules, part, timeZone)));
            return value;
        };
        for (const [customer, parts] of matchingCustomers(saved, evaluated)) {
            const windows: RangeWindow[] = [];
            let whole = true;
            for (const part of parts) {
                const found = await compile(part);
                if (found) windows.push(...found);
                else whole = false;
            }
            if (whole) out.set(customer, windows);
        }
        return out;
    }

    // The rules re-evaluated over our catalogue, soft-deleted products included: conditions would count their lines.
    private evaluate(
        ctx: RequestContext,
        rules: readonly FrozenRule[],
        days: DayInterval,
    ): Promise<EvaluatedRow[]> {
        const params = new SqlParams();
        const cte = effectiveRangeCte(rules, days.from, params, true);
        const from = params.add(days.from);
        const to = params.add(days.to);
        return ctxQueryBounded<EvaluatedRow>(
            this.connection,
            ctx,
            `WITH ${cte}
             SELECT p."customFieldsExternalid" AS "productErpId",
                    greatest(e."validFrom", ${from}::date)::text AS "from",
                    least(e."validTo", ${to}::date)::text AS "to"
               FROM eff_range e JOIN product p ON p.id = e."productId"
              WHERE p."customFieldsExternalid" IS NOT NULL AND p."customFieldsExternalid" <> ''
                AND daterange(e."validFrom", e."validTo") && daterange(${from}::date, ${to}::date)`,
            params.values,
            MAX_EVALUATED_ROWS,
        );
    }

    private async compile(
        ctx: RequestContext,
        rules: readonly FrozenRule[],
        part: DayInterval,
        timeZone: string,
    ): Promise<RangeWindow[] | null> {
        const result = await compileSelection(this.connection, ctx, rules, part.from, part.to, {
            includeDeleted: true,
        });
        if (result.state !== 'OK') return null;
        return result.periods.map(period => ({
            validFrom: localDayStart(period.from, timeZone),
            validTo: localDayStart(period.to, timeZone),
            include: period.include,
            exclude: period.exclude,
        }));
    }
}

// Ranges of one customer never share a product on a day, so windows of the same days without excludes become one slice.
function united(windows: readonly RangeWindow[]): RangeWindow[] {
    const out: RangeWindow[] = [];
    for (const window of windows) {
        const same = out.find(
            other =>
                !window.exclude?.length &&
                !other.exclude?.length &&
                other.validFrom.getTime() === window.validFrom.getTime() &&
                other.validTo.getTime() === window.validTo.getTime() &&
                (other.include?.length ?? 0) + (window.include?.length ?? 0) <=
                    MAX_CONDITIONS_PER_LIST,
        );
        if (same) same.include = [...(same.include ?? []), ...(window.include ?? [])];
        else out.push({ ...window });
    }
    return out;
}
