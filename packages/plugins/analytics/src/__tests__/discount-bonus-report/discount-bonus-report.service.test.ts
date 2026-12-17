import { beforeEach, describe, expect, it, vi } from 'vitest';
import { QueryTooLargeError } from 'shared';
import type { RequestContext } from '@vendure/core';

import {
    DiscountBonusReportService,
    REPORT_BUDGET_MS,
} from '../../discount-bonus-report/discount-bonus-report.service';
import type { DiscountBonusInput } from '../../discount-bonus-report/discount-bonus-report.service';
import { OrderMetricsError } from '../../order-analytics/order-metrics.types';
import { ReportPartnerPort } from '../../discount-bonus-report/report-ports';
import type { GrossProfitRow } from '../../gross-profit/gross-profit.types';

const row = (
    id: string,
    revenue = '100.00',
    bonus: string | null = '5.00',
    discount: string | null = null,
): GrossProfitRow => ({
    periodStart: null,
    dimensionId: id,
    currency: '643',
    revenueNet: revenue,
    coveredRevenueNet: null,
    cost: '999.00',
    grossProfit: '999.00',
    retroBonus: bonus,
    coveredRetroBonus: null,
    grossProfitBeforeRetroBonus: null,
    discount,
    discountLinesUnknown: discount === null ? 0 : 2,
    coverage: { linesTotal: 0, linesWithCost: 0, linesEstimated: 0 },
});

const from = new Date('2026-01-01T00:00:00Z');
const to = new Date('2026-02-01T00:00:00Z');
const input = (over: Partial<DiscountBonusInput> = {}): DiscountBonusInput => ({
    from,
    to,
    dimension: 'COUNTERPARTY',
    ...over,
});

let granted = true;
const ctx = { userHasPermissions: () => granted } as unknown as RequestContext;
let getGrossProfit: ReturnType<typeof vi.fn>;
let visible: string[] | null;
let customerNames: Array<{ erpId: string; name: string }>;
let orgGroups: string[][];
let partnerPort: ReportPartnerPort;

const build = (): DiscountBonusReportService =>
    new DiscountBonusReportService(
        { getGrossProfit } as never,
        { visibleCustomerErpIds: async () => visible } as never,
        { find: async () => customerNames } as never,
        { erpIds: async () => [] } as never,
        {
            labelsFor: async (_c: unknown, _d: string, ids: string[]) =>
                new Map(ids.map(i => [i, `name-${i}`])),
        } as never,
        { groups: async () => orgGroups } as never,
        { getRepository: () => ({ find: async () => [] }) } as never,
        partnerPort,
    );

beforeEach(() => {
    granted = true;
    visible = null;
    customerNames = [];
    orgGroups = [[]];
    getGrossProfit = vi.fn(async () => [row('c1'), row('c2', '300.00', '15.00')]);
    partnerPort = new ReportPartnerPort();
});

describe('DiscountBonusReportService', () => {
    it('reports revenue and retro bonus with shares and a total, and never touches cost or profit', async () => {
        const result = await build().query(ctx, input());

        expect(result.state).toBe('OK');
        expect(result.rows.map(r => r.dimensionId)).toEqual(['c2', 'c1']);
        expect(result.total).toMatchObject({
            revenueNet: '400.00',
            retroBonus: '20.00',
            retroBonusShare: '5.00',
        });
        expect(JSON.stringify(result)).not.toContain('999');
        expect(getGrossProfit.mock.calls[0][0]).toMatchObject({
            granularity: 'NONE',
            dimension: 'COUNTERPARTY',
        });
    });

    it('shows no discount figures while the analytics service sends none, never zero', async () => {
        const result = await build().query(ctx, input());

        expect(result.discountsState).toBe('NOT_CONFIGURED');
        expect(result.total?.discount).toBeNull();
        expect(result.rows.every(r => r.discount === null && r.discountShare === null)).toBe(true);
    });

    it('answers a timeout as unavailable with the timed-out flag, within the budget', async () => {
        getGrossProfit.mockRejectedValue(new OrderMetricsError('TIMEOUT', 'deadline'));
        const result = await build().query(ctx, input());

        expect(result).toMatchObject({ state: 'UNAVAILABLE', timedOut: true, rows: [] });
        expect(getGrossProfit.mock.calls[0][1]).toBeLessThanOrEqual(REPORT_BUDGET_MS);
    });

    it('asks for the discounts and sums the discount of the rows with its share of the revenue', async () => {
        getGrossProfit.mockResolvedValue([
            row('c1', '100.00', '5.00', '10.00'),
            row('c2', '300.00', '15.00', '-2.50'),
        ]);
        const result = await build().query(ctx, input());

        expect(getGrossProfit.mock.calls[0][0]).toMatchObject({ includeDiscounts: true });
        expect(result.discountsState).toBe('OK');
        expect(result.total).toMatchObject({ discount: '7.50', discountShare: '1.84' });
        expect(result.discountLinesUnknown).toBe(4);
    });

    it('sends only the customers the viewer sees and nothing outside them', async () => {
        visible = ['c1', 'c9'];
        await build().query(ctx, input());

        expect(getGrossProfit.mock.calls[0][0].counterpartyIds).toEqual(['c1', 'c9']);
    });

    it('answers empty without a call when a typed name matches nothing', async () => {
        const result = await build().query(
            ctx,
            input({ entityFilters: [{ kind: 'CUSTOMER', values: ['nobody'], exact: true }] }),
        );

        expect(result.rows).toEqual([]);
        expect(getGrossProfit).not.toHaveBeenCalled();
    });

    it('fails closed on a partner filter when the partners source is missing or finds nothing visible', async () => {
        const result = await build().query(ctx, input({ partnerFilters: [{ ids: ['7'] }] }));

        expect(result.rows).toEqual([]);
        expect(getGrossProfit).not.toHaveBeenCalled();
    });

    it('cuts the call to the visible members of the picked partner and excludes the members of an excluded one', async () => {
        visible = ['c1', 'c2', 'c3'];
        partnerPort.register({
            membersOf: async (_c, ids) => (ids[0] === '7' ? ['c2', 'c3', 'c8'] : ['c3']),
            partnersOf: async () => new Map(),
        });
        await build().query(
            ctx,
            input({ partnerFilters: [{ ids: ['7'] }, { ids: ['8'], exclude: true }] }),
        );

        const sent = getGrossProfit.mock.calls[0][0];
        expect(sent.counterpartyIds).toEqual(['c2', 'c3']);
        expect(sent.excludeCounterpartyIds).toEqual(['c3']);
    });

    it('rolls counterparties up to partners and groups the rest as not specified', async () => {
        partnerPort.register({
            membersOf: async () => [],
            partnersOf: async () =>
                new Map([
                    ['c1', { id: '7', name: 'Partner A' }],
                    ['c2', { id: '7', name: 'Partner A' }],
                ]),
        });
        getGrossProfit.mockResolvedValue([row('c1'), row('c2'), row('c3')]);
        const result = await build().query(ctx, input({ dimension: 'PARTNER' }));

        expect(result.rows.map(r => [r.dimensionId, r.label, r.revenueNet])).toEqual([
            ['7', 'Partner A', '200.00'],
            ['', '', '100.00'],
        ]);
        expect(result.rows.map(r => r.withoutPartner)).toEqual([false, true]);
        expect(result.total?.revenueNet).toBe('300.00');
        expect(result.total?.revenueNet).toBe('300.00');
    });

    it('refuses the partner view without the partners right', async () => {
        granted = false;

        await expect(build().query(ctx, input({ dimension: 'PARTNER' }))).rejects.toThrow();
        await expect(
            build().query(ctx, input({ partnerFilters: [{ ids: ['7'] }] })),
        ).rejects.toThrow();
        expect(getGrossProfit).not.toHaveBeenCalled();
    });

    it('answers a second identical query from the cache within the window', async () => {
        const service = build();
        await service.query(ctx, input());
        await service.query(ctx, input());

        expect(getGrossProfit).toHaveBeenCalledTimes(1);
    });

    it('does not share the cache between viewers with different visible customers', async () => {
        const service = build();
        visible = ['c1'];
        await service.query(ctx, input());
        visible = ['c2'];
        await service.query(ctx, input());

        expect(getGrossProfit).toHaveBeenCalledTimes(2);
    });

    it('is too large rather than partial when the calls exceed the budget', async () => {
        orgGroups = Array.from({ length: 30 }, () => ['o']);
        const result = await build().query(ctx, input());

        expect(result.state).toBe('TOO_LARGE');
        expect(getGrossProfit).not.toHaveBeenCalled();
    });

    it('maps a too-large error of the service to the state', async () => {
        getGrossProfit.mockRejectedValue(new QueryTooLargeError(10));
        const result = await build().query(ctx, input());

        expect(result.state).toBe('TOO_LARGE');
    });
});
