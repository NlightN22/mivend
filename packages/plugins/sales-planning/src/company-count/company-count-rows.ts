import type { TerritoryPlanRow } from '../company-weight-fact.service';

export interface CompanyCountChannelDto {
    metric: string;
    metricName: string;
    channelId: string;
    channelName: string;
    territories: number;
    target: number;
    fact: number | null;
    unavailableReason: string | null;
}

export type TerritoryFigure = { fact: number } | { reason: string };

// One row per channel that has a territory: counts add up inside a channel only, and a territory that gives no
// figure leaves the channel row without one (never a partial sum, never a zero).
export function channelRows(input: {
    metric: string;
    metricName: string;
    territories: readonly TerritoryPlanRow[];
    names: ReadonlyMap<number, string>;
    targets: ReadonlyMap<string, number>;
    figures: ReadonlyMap<number, TerritoryFigure>;
}): CompanyCountChannelDto[] {
    const byChannel = new Map<number, TerritoryPlanRow[]>();
    for (const row of input.territories) {
        byChannel.set(row.channelId, [...(byChannel.get(row.channelId) ?? []), row]);
    }
    return [...byChannel.entries()]
        .map(([channelId, rows]) => {
            const figures = rows.map(r => input.figures.get(r.territoryId) as TerritoryFigure);
            const failed = figures.find((f): f is { reason: string } => 'reason' in f);
            const fact = failed
                ? null
                : figures.reduce((sum, f) => sum + (f as { fact: number }).fact, 0);
            return {
                metric: input.metric,
                metricName: input.metricName,
                channelId: String(channelId),
                channelName: input.names.get(channelId) ?? String(channelId),
                territories: rows.length,
                target: input.targets.get(`${input.metric}|${channelId}`) ?? 0,
                fact,
                unavailableReason: failed?.reason ?? null,
            };
        })
        .sort(
            (a, b) =>
                a.channelName.localeCompare(b.channelName) ||
                Number(a.channelId) - Number(b.channelId),
        );
}
