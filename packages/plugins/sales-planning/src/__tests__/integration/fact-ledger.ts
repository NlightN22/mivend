import type { TurnoverSlice } from '@mivend/plugin-analytics';

import { SalesPlanLine } from '../../entities/sales-plan-line.entity';
import { SalesPlan } from '../../entities/sales-plan.entity';
import { SalesPlanVersion } from '../../entities/sales-plan-version.entity';
import { KpiFactSourceService } from '../../kpi-fact-source.service';
import { PartnerLinksService } from '../../partner-links.service';
import { SalesPlanFactService } from '../../sales-plan-fact.service';
import { businessTimeZone, periodBounds } from '../../sales-plan-period';
import type { CompositionFixture } from './composition-fixture';

// The customer cp-1 buys this much of each product every day.
export const SOLD_PER_DAY: Record<string, number> = { 'p-bolt': 1000, 'p-nut': 100 };

const DAY = 86_400_000;
const iso = (date: Date): string => date.toISOString().slice(0, 10);
const now = new Date();
const first = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
const last = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 2, 0));
const midnight = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
const daysBetween = (from: Date, to: Date): number => Math.round((+to - +from) / DAY);

export const today = iso(now);
export const period = {
    from: iso(first),
    to: iso(last),
    days: daysBetween(first, last) + 1,
    daysBeforeToday: daysBetween(first, midnight),
    daysFromToday: daysBetween(midnight, last) + 1,
};

// Answers slices from the daily sales above, the way the analytics service cuts them.
const slices = (whole: { from: Date; to: Date }): object => ({
    resolveGroups: async () => ({
        state: 'OK',
        productCategoryIds: [],
        customerGroupIds: [],
        empty: false,
    }),
    visibleScope: async () => ({ visible: null }),
    callsFor: () => 1,
    query: async (_ctx: unknown, input: { slices: TurnoverSlice[] }) => ({
        state: 'OK',
        limitedToVisibleCustomers: false,
        rows: input.slices.map(slice => {
            const from =
                slice.validFrom && slice.validFrom > whole.from ? slice.validFrom : whole.from;
            const to = slice.validTo && slice.validTo < whole.to ? slice.validTo : whole.to;
            const products = slice.condition?.productIds?.length
                ? slice.condition.productIds
                : Object.keys(SOLD_PER_DAY);
            const perDay = products.reduce((sum, id) => sum + (SOLD_PER_DAY[id] ?? 0), 0);
            return {
                sliceId: slice.sliceId,
                currency: 'RUB',
                productAmount: String(Math.max(0, daysBetween(from, to)) * perDay),
            };
        }),
    }),
});

// The fact of the cp-1 line of a version, in major units, through the real fact service and range reads.
export async function customerFact(f: CompositionFixture, versionId: number): Promise<number> {
    const version = await f.dataSource
        .getRepository(SalesPlanVersion)
        .findOneByOrFail({ id: versionId });
    const plan = await f.dataSource
        .getRepository(SalesPlan)
        .findOneByOrFail({ id: version.planId });
    const shown = await f.dataSource.getRepository(SalesPlanLine).findBy({ versionId });
    const uuid = await f.partnerUuid(1);
    const line = shown.find(l => l.kind === 'partner' && l.subjectId === uuid);
    if (!line) throw new Error('The plan has no line of the customer');
    const whole = periodBounds(plan.periodStart, plan.periodEnd, businessTimeZone());
    const service = new SalesPlanFactService(
        f.connection,
        { visibleLines: async () => ({ version, shown }) } as never,
        new KpiFactSourceService({} as never, {} as never, slices(whole) as never),
        f.rows,
        { pending: async () => [] } as never,
        { windows: async () => null } as never,
        new PartnerLinksService(f.connection),
        {} as never,
        {} as never,
        {} as never,
    );
    const { rows } = await service.fact(f.ctx, versionId, null, true, [line.id as number]);
    if (rows[0].fact === null) throw new Error(String(rows[0].unavailableReason));
    return rows[0].fact / 100;
}
