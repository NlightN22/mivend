import { describe, expect, it, vi } from 'vitest';
import { EntityNotFoundError, UserInputError } from '@vendure/core';
import { QueryTooLargeError } from 'shared';

import { CountSplitService } from '../../count-split.service';

const LINE = { id: 3, versionId: 9, metric: 'act' };

interface Setup {
    line?: unknown;
    view?: unknown;
    outcome?: { fact: number | null; reason: string | null };
    rows?: Array<{ dimensionId: string; activeUnits: number }>;
    names?: Map<string, string>;
    namesError?: Error;
    unit?: string;
}

function make(setup: Setup = {}) {
    const read = vi.fn(async (_c: unknown, input: { split: { rows: unknown[] } }) => {
        input.split.rows.push(...(setup.rows ?? []));
        return () => setup.outcome ?? { fact: 1, reason: null, outside: null };
    });
    const of = vi.fn(async () => {
        if (setup.namesError) throw setup.namesError;
        return setup.names ?? new Map();
    });
    const repo = (found: unknown) => ({
        findOneBy: async () => found,
        findOneByOrFail: async () => found,
    });
    const service = new CountSplitService(
        {
            getRepository: (_c: unknown, entity: { name: string }) =>
                repo(
                    entity.name === 'SalesPlanLine'
                        ? setup.line === undefined
                            ? LINE
                            : setup.line
                        : { id: 1 },
                ),
        } as never,
        {
            visibleLines: async () =>
                setup.view === undefined
                    ? {
                          version: {
                              planId: 1,
                              snapshot: { kpis: { act: { unit: setup.unit ?? 'count' } } },
                          },
                          shown: [LINE],
                      }
                    : setup.view,
        } as never,
        { read } as never,
        { of } as never,
    );
    const ask = (over: Record<string, unknown> = {}) =>
        service.split({} as never, {
            planId: 1,
            lineId: 3,
            kpiCode: 'act',
            month: '2026-11',
            by: 'brand',
            mayReadFact: true,
            ...over,
        });
    return { ask, read, of };
}

describe('CountSplitService', () => {
    it('asks the count fact for one month with the dimension and sorts the named rows by customers', async () => {
        const { ask, read } = make({
            rows: [
                { dimensionId: 'b1', activeUnits: 2 },
                { dimensionId: '', activeUnits: 1 },
                { dimensionId: 'b2', activeUnits: 5 },
            ],
            names: new Map([['b1', 'Brand One']]),
        });
        const answer = await ask();
        expect(read.mock.calls[0][1]).toMatchObject({
            split: { month: '2026-11', by: 'MANUFACTURER' },
        });
        expect(answer).toEqual({
            unavailableReason: null,
            rows: [
                { valueId: 'b2', name: 'b2', activeUnits: 5 },
                { valueId: 'b1', name: 'Brand One', activeUnits: 2 },
                { valueId: null, name: '', activeUnits: 1 },
            ],
        });
    });

    it('maps each choice to its analytics dimension', async () => {
        for (const [by, dimension] of [
            ['productCategory', 'PRODUCT_CATEGORY'],
            ['manager', 'COUNTERPARTY_MANAGER'],
        ]) {
            const { ask, read } = make();
            await ask({ by });
            expect(read.mock.calls[0][1]).toMatchObject({ split: { by: dimension } });
        }
    });

    it('answers a reason and no rows when the figure is unavailable, never partial rows', async () => {
        const { ask, of } = make({
            outcome: { fact: null, reason: 'analytics unavailable' },
            rows: [{ dimensionId: 'b1', activeUnits: 2 }],
        });
        expect(await ask()).toEqual({ unavailableReason: 'analytics unavailable', rows: [] });
        expect(of).not.toHaveBeenCalled();
    });

    it('answers too large when the names cannot be read within the bound', async () => {
        const { ask } = make({
            rows: [{ dimensionId: 'b1', activeUnits: 2 }],
            namesError: new QueryTooLargeError(5000),
        });
        expect(await ask()).toEqual({ unavailableReason: 'fact request too large', rows: [] });
    });

    it('rethrows other name errors', async () => {
        const { ask } = make({
            rows: [{ dimensionId: 'b1', activeUnits: 2 }],
            namesError: new Error('boom'),
        });
        await expect(ask()).rejects.toThrow('boom');
    });

    it('has no figure without the analytics right, and no call', async () => {
        const { ask, read } = make();
        expect(await ask({ mayReadFact: false })).toEqual({
            unavailableReason: 'no analytics right',
            rows: [],
        });
        expect(read).not.toHaveBeenCalled();
    });

    it('has no figure for a KPI that is not a count', async () => {
        const { ask } = make({ unit: 'money' });
        expect((await ask()).unavailableReason).toBe('no fact source');
    });

    it('gives a viewer who cannot see the line, or the wrong plan or KPI, nothing', async () => {
        await expect(make({ view: null }).ask()).rejects.toBeInstanceOf(EntityNotFoundError);
        await expect(make({ line: null }).ask()).rejects.toBeInstanceOf(EntityNotFoundError);
        await expect(make().ask({ planId: 2 })).rejects.toBeInstanceOf(EntityNotFoundError);
        await expect(make().ask({ kpiCode: 'other' })).rejects.toBeInstanceOf(EntityNotFoundError);
        const hidden = { version: { planId: 1, snapshot: null }, shown: [] };
        await expect(make({ view: hidden }).ask()).rejects.toBeInstanceOf(EntityNotFoundError);
    });

    it('refuses a month that is not YYYY-MM', async () => {
        await expect(make().ask({ month: '2026-13' })).rejects.toBeInstanceOf(UserInputError);
    });
});
