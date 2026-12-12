import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery } from 'shared';

import { sliceByKey } from './slices/slice-registry';
import { ALL_SLICE_KEY, type CriterionNode } from './types';

export interface ScopeFreshness {
    // Slices whose data is older than their allowed age: unknown, never "applies".
    stale: ReadonlySet<string>;
    // The oldest data behind the answer; now when every slice is live.
    dataDate: Date;
}

const HOUR_MS = 3_600_000;

export function judgeFreshness(
    dates: ReadonlyMap<string, Date | null>,
    maxAgeHours: ReadonlyMap<string, number | null>,
    now: Date,
): ScopeFreshness {
    const stale = new Set<string>();
    let oldest = now;
    for (const [key, date] of dates) {
        const limit = maxAgeHours.get(key);
        if (
            limit !== null &&
            limit !== undefined &&
            (!date || now.getTime() - date.getTime() > limit * HOUR_MS)
        ) {
            stale.add(key);
        }
        if (date && date < oldest) oldest = date;
    }
    return { stale, dataDate: oldest };
}

@Injectable()
export class SliceFreshnessService {
    constructor(private readonly connection: TransactionalConnection) {}

    async of(
        ctx: RequestContext,
        criteria: readonly CriterionNode[],
        now: Date = new Date(),
    ): Promise<ScopeFreshness> {
        const keys = new Set(criteria.map(c => c.sliceKey).filter(key => key !== ALL_SLICE_KEY));
        const dates = new Map<string, Date | null>();
        const limits = new Map<string, number | null>();
        for (const key of keys) {
            const def = sliceByKey(key);
            if (!def?.dataDateSql) continue;
            const [row] = await ctxQuery<Array<{ at: Date | null }>>(
                this.connection,
                ctx,
                `SELECT (${def.dataDateSql}) AS at`,
            );
            dates.set(key, row?.at ?? null);
            limits.set(key, def.freshnessMaxAgeHours);
        }
        return judgeFreshness(dates, limits, now);
    }
}
