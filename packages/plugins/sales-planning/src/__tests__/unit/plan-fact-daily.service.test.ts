import { describe, expect, it, vi, type Mock } from 'vitest';

import {
    PlanFactDailyService,
    type PlanFactDailyDto,
} from '../../plan-fact-daily/plan-fact-daily.service';

const U = '00000000-0000-4000-8000-000000000001';
const base = {
    versionId: 7,
    factSource: 'turnover',
    lineId: '11',
    planNumber: '100',
    metric: 'turnover',
    name: 'Turnover',
    unit: 'money',
    brands: [],
    periodStart: '2027-01-01',
    periodEnd: '2027-01-31',
    plan: 10_000,
    fact: 350,
    unavailableReason: null,
};

interface Setup {
    rows?: Array<
        Partial<Omit<typeof base, 'fact' | 'unavailableReason'>> & {
            fact?: number | null;
            unavailableReason?: string | null;
        }
    >;
    kind?: string;
    territoryId?: number | null;
    table?: { days: Map<string, Map<string, number>>; complete: boolean; currency: string } | null;
    allowed?: boolean;
}

function make(setup: Setup = {}): {
    read: (lineId?: string | null) => Promise<PlanFactDailyDto>;
    source: { fetchDaily: Mock<(...args: unknown[]) => Promise<unknown>> };
} {
    const performance = {
        read: vi.fn(async () => (setup.rows ?? [{}]).map(r => ({ ...base, ...r }))),
    };
    const subject = setup.kind === 'partner' ? U : 'erp-manager';
    const lines = {
        visibleLines: vi.fn(async () => ({
            version: {
                basis: 'orders',
                snapshot: {
                    kpis: { turnover: { factSource: 'turnover', unit: 'money', filters: [] } },
                    sets: {},
                },
            },
            plan: {
                periodStart: '2027-01-01',
                periodEnd: '2027-01-31',
                territoryId: setup.territoryId ?? null,
            },
            shown: [{ id: 11, kind: setup.kind ?? 'manager', subjectId: subject }],
        })),
    };
    const days = new Map([
        ['2027-01-02', 100],
        ['2027-01-05', 250],
    ]);
    const table =
        setup.table === undefined
            ? {
                  days: new Map([[setup.kind === 'partner' ? 'c1' : subject, days]]),
                  complete: true,
                  currency: 'RUB',
              }
            : setup.table;
    const source = { fetchDaily: vi.fn(async (..._args: unknown[]) => table) };
    const links = {
        membership: vi.fn(async () => new Map([[`${U}|c1`, [{ from: '2000-01-01', to: null }]]])),
    };
    const ctx = { userHasPermissions: () => setup.allowed ?? true };
    const service = new PlanFactDailyService(
        performance as never,
        lines as never,
        source as never,
        links as never,
    );
    return {
        read: (lineId: string | null = null) =>
            service.read(ctx as never, '1', '2027-01', lineId, '2027-01-06'),
        source,
    };
}

describe('PlanFactDailyService', () => {
    it('ends the cumulative series at the month fact of the line', async () => {
        const dto = await make().read();
        expect(dto.state).toBe('OK');
        expect(dto.days.at(-1)).toEqual({ day: '2027-01-06', cumulative: base.fact });
        expect(dto.days).toHaveLength(6);
        expect(dto.plan).toBe(10_000);
    });

    it('reads a partner line over the units of the partner, one read', async () => {
        const m = make({ kind: 'partner' });
        const dto = await m.read();
        expect(dto.state).toBe('OK');
        expect(m.source.fetchDaily).toHaveBeenCalledTimes(1);
        expect(m.source.fetchDaily.mock.calls[0][2]).toBe('customer');
    });

    it('states NO_PLAN when no turnover line of the month is visible', async () => {
        expect((await make({ rows: [{ factSource: 'gross-profit' }] }).read()).state).toBe(
            'NO_PLAN',
        );
    });

    it('states FORBIDDEN without the analytics right and reads no fact', async () => {
        const m = make({ allowed: false });
        expect((await m.read()).state).toBe('FORBIDDEN');
        expect(m.source.fetchDaily).not.toHaveBeenCalled();
    });

    it('names the reason when the month fact is missing', async () => {
        const hidden = make({ rows: [{ fact: null, unavailableReason: 'customers hidden' }] });
        expect((await hidden.read()).state).toBe('HIDDEN');
        expect(hidden.source.fetchDaily).not.toHaveBeenCalled();
    });

    it('does not read a territory plan by day', async () => {
        expect((await make({ territoryId: 5 }).read()).state).toBe('UNSUPPORTED');
    });

    it('shows nothing rather than a series that disagrees with the month fact', async () => {
        expect((await make({ rows: [{ fact: 999 }] }).read()).state).toBe('UNAVAILABLE');
    });

    it('is hidden when the scoped answer has no row for the line', async () => {
        const table = { days: new Map(), complete: false, currency: 'RUB' };
        expect((await make({ table }).read()).state).toBe('HIDDEN');
    });

    it('is unavailable when analytics does not answer', async () => {
        expect((await make({ table: null }).read()).state).toBe('UNAVAILABLE');
    });

    it('picks the requested line and offers every line', async () => {
        const m = make({ rows: [{}, { lineId: '12', name: 'Other', fact: 0 }] });
        const dto = await m.read('12');
        expect(dto.lines.map(l => l.lineId)).toEqual(['11', '12']);
        expect(dto.lineId).toBe('12');
    });
});
