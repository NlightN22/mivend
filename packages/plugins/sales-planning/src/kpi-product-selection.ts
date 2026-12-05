import type { RequestContext, TransactionalConnection } from '@vendure/core';
import { compileSelection } from 'shared';

import type { FactSegment } from './kpi-rules';
import { localDayStart } from './sales-plan-period';
import { dayAfter, type SliceSelection } from './territory-range-split';
import type { FrozenRule } from './types';

const SALES_WINDOW_MONTHS = 12;

// The sales basis of the slices call takes about a year per call: a longer segment is read year by year and added up.
export function salesWindows(segment: FactSegment): FactSegment[] {
    const out: FactSegment[] = [];
    let from = segment.from;
    for (;;) {
        const [year, month] = from.split('-').map(Number);
        const next = new Date(Date.UTC(year, month - 1 + SALES_WINDOW_MONTHS, 1))
            .toISOString()
            .slice(0, 10);
        if (next > segment.to) return [...out, { ...segment, from }];
        const last = new Date(Date.parse(`${next}T00:00:00Z`) - 86_400_000);
        out.push({ ...segment, from, to: last.toISOString().slice(0, 10) });
        from = next;
    }
}

export type SegmentSelection =
    | { ok: true; selection: SliceSelection[] }
    | { ok: false; reason: 'empty slice set' | 'fact request too large' };

// The product rules of one segment as dated slice conditions; days that select nothing give no figure.
export async function segmentSelection(
    db: Pick<TransactionalConnection, 'getRepository'>,
    ctx: RequestContext,
    rules: readonly FrozenRule[],
    segment: { from: string; to: string },
    timeZone: string,
): Promise<SegmentSelection> {
    const compiled = await compileSelection(db, ctx, rules, segment.from, dayAfter(segment.to));
    if (compiled.state === 'EMPTY') return { ok: false, reason: 'empty slice set' };
    if (compiled.state === 'TOO_LARGE') return { ok: false, reason: 'fact request too large' };
    return {
        ok: true,
        selection: compiled.periods.map(period => ({
            validFrom: localDayStart(period.from, timeZone),
            validTo: localDayStart(period.to, timeZone),
            include: period.include,
            exclude: period.exclude,
        })),
    };
}
