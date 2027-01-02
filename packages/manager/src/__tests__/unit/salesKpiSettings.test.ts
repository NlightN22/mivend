// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, defineComponent, h, nextTick } from 'vue';
import {
    currentMonth,
    isMonth,
    monthEnd,
    monthRangeError,
    monthStart,
} from '../../utils/salesMonths';
import { endMonthError, memberState } from '../../utils/sliceMembers';
import { factReasonKey } from '../../utils/salesPlanFactReason';
import enSalesPlans from '../../i18n/en/salesPlans';
import ruSalesPlans from '../../i18n/ru/salesPlans';
import enKpis from '../../i18n/en/salesKpis';
import ruKpis from '../../i18n/ru/salesKpis';

const kpiApi = vi.hoisted(() => ({ createKpi: vi.fn(), updateKpi: vi.fn() }));
const sliceApi = vi.hoisted(() => ({
    fetchSliceSetOptions: vi.fn(),
    addSliceMembers: vi.fn(),
    searchSliceSubjects: vi.fn(),
    createSliceSet: vi.fn(),
}));
vi.mock('../../api/salesPlanKpis', async importOriginal => ({
    ...(await importOriginal<typeof import('../../api/salesPlanKpis')>()),
    createKpi: kpiApi.createKpi,
    updateKpi: kpiApi.updateKpi,
}));
vi.mock('../../api/salesSlices', async importOriginal => ({
    ...(await importOriginal<typeof import('../../api/salesSlices')>()),
    ...sliceApi,
}));

import { AdminApiError } from '../../api/client';
import { useSalesPlanKpiForm, type SalesPlanKpiForm } from '../../composables/useSalesPlanKpiForm';
import { useAddSliceMembers, type AddSliceMembers } from '../../composables/useAddSliceMembers';
import { useCreateSliceSet, type CreateSliceSetForm } from '../../composables/useCreateSliceSet';
import type { SalesPlanKpi } from '../../api/salesPlanKpis';

function keys(value: unknown, prefix = ''): string[] {
    if (typeof value !== 'object' || value === null) return [prefix];
    return Object.entries(value).flatMap(([k, v]) => keys(v, prefix ? `${prefix}.${k}` : k));
}
function mount<T>(setup: () => T): T {
    let out!: T;
    createApp(
        defineComponent({
            setup() {
                out = setup();
                return () => h('div');
            },
        }),
    ).mount(document.createElement('div'));
    return out;
}
const settle = async (): Promise<void> => {
    for (let i = 0; i < 5; i += 1) await nextTick();
    await new Promise(resolve => setTimeout(resolve, 0));
};

describe('months', () => {
    it('maps a month to its first and last day', () => {
        expect(monthStart('2026-02')).toBe('2026-02-01');
        expect(monthEnd('2028-02')).toBe('2028-02-29');
        expect(monthEnd('2026-12')).toBe('2026-12-31');
        expect(isMonth('2026-13')).toBe(false);
        expect(currentMonth(new Date(2026, 10, 29))).toBe('2026-11');
    });

    it('names the first problem of a month range', () => {
        expect(monthRangeError('', '')).toBe('fromRequired');
        expect(monthRangeError('', '', false)).toBeNull();
        expect(monthRangeError('2026-13', '')).toBe('badMonth');
        expect(monthRangeError('2026-05', '2026-04')).toBe('endBeforeStart');
        expect(monthRangeError('2026-05', '')).toBeNull();
    });
});

describe('slice members', () => {
    const member = (
        from: string,
        to: string | null,
    ): { validFrom: string; validTo: string | null } => ({
        validFrom: `${from}-01T00:00:00.000Z`,
        validTo: to ? `${to}-28T00:00:00.000Z` : null,
    });

    it('reads the state on months: a member ending this month is still active in it', () => {
        const now = '2026-11-15T00:00:00.000Z';
        expect(memberState(member('2026-12', null), now)).toBe('notStarted');
        expect(memberState(member('2026-01', '2026-11'), now)).toBe('active');
        expect(memberState(member('2026-01', '2026-10'), now)).toBe('ended');
        expect(memberState(member('2026-01', null), now)).toBe('active');
    });

    it('ends a member by a month not before its start and earlier than its end', () => {
        const m = member('2026-03', '2026-09');
        expect(endMonthError(m, '', '2026-04-10')).toBe('required');
        expect(endMonthError(m, '2026-03', '2026-04-10')).toBe('inThePast');
        expect(endMonthError(m, '2026-02', '2026-01-10')).toBe('beforeStart');
        expect(endMonthError(m, '2026-09', '2026-04-10')).toBe('notEarlier');
        expect(endMonthError(m, '2026-06', '2026-04-10')).toBeNull();
        expect(endMonthError(member('2026-03', null), '2026-12', '2026-04-10')).toBeNull();
    });
});

describe('fact reasons and catalogues', () => {
    it('has a text for every reason the server names, both languages, and one for an unknown one', () => {
        for (const reason of [
            'unsupported filter',
            'empty slice set',
            'no fact source',
            'no analytics right',
            'analytics unavailable',
            'mixed currencies',
            'fact request too large',
            null,
            'something new',
        ]) {
            const key = factReasonKey(reason).replace('salesPlans.fact.reason.', '');
            expect(enSalesPlans.fact.reason).toHaveProperty(key);
            expect(ruSalesPlans.fact.reason).toHaveProperty(key);
        }
        expect(factReasonKey('something new')).toBe('salesPlans.fact.reason.unknown');
    });

    it('has the same keys in en and ru', () => {
        expect(keys(ruKpis).sort()).toEqual(keys(enKpis).sort());
        expect(keys(ruSalesPlans).sort()).toEqual(keys(enSalesPlans).sort());
    });
});

describe('KPI form', () => {
    beforeEach(() => {
        kpiApi.createKpi.mockReset().mockResolvedValue({ code: 'focus' });
        kpiApi.updateKpi.mockReset().mockResolvedValue({ code: 'focus' });
        sliceApi.fetchSliceSetOptions.mockReset().mockResolvedValue([
            { code: 'brands-a', name: 'Brands A', dimension: 'brand' },
            { code: 'brands-b', name: 'Brands B', dimension: 'brand' },
            { code: 'groups-a', name: 'Groups A', dimension: 'productGroup' },
        ]);
    });

    it('asks for a name before it sends anything', async () => {
        const form: SalesPlanKpiForm = mount(() => useSalesPlanKpiForm(null));
        await settle();
        expect(await form.submit()).toBeNull();
        expect(form.errors.value.name).toBe('nameRequired');
        expect(kpiApi.createKpi).not.toHaveBeenCalled();
    });

    it('requires a fact source for a money KPI before it sends anything', async () => {
        const form: SalesPlanKpiForm = mount(() => useSalesPlanKpiForm(null));
        await settle();
        form.draft.value.name = 'Focus';
        expect(await form.submit()).toBeNull();
        expect(form.errors.value.factSource).toBe('factSourceRequired');
        expect(kpiApi.createKpi).not.toHaveBeenCalled();
        form.draft.value.factSource = 'turnover';
        await form.submit();
        expect(kpiApi.createKpi).toHaveBeenCalledTimes(1);
    });

    it('keeps the server reason code of a refused save', async () => {
        kpiApi.createKpi.mockRejectedValueOnce(
            new AdminApiError('x', { code: 'KPI_FACT_SOURCE_REQUIRED' }),
        );
        const form: SalesPlanKpiForm = mount(() => useSalesPlanKpiForm(null));
        await settle();
        form.draft.value.name = 'Focus';
        form.draft.value.factSource = 'turnover';
        expect(await form.submit()).toBeNull();
        expect(form.failureCode.value).toBe('KPI_FACT_SOURCE_REQUIRED');
    });

    it('keeps one set per dimension and sends the choice with the draft', async () => {
        const form: SalesPlanKpiForm = mount(() => useSalesPlanKpiForm(null));
        await settle();
        form.draft.value.name = 'Focus';
        form.draft.value.factSource = 'turnover';
        form.choose('brand', 'brands-a');
        form.choose('productGroup', 'groups-a');
        form.choose('brand', 'brands-b');
        expect(form.draft.value.setCodes.sort()).toEqual(['brands-b', 'groups-a']);
        expect(form.chosen('brand')).toBe('brands-b');
        form.choose('brand', '');
        expect(form.draft.value.setCodes).toEqual(['groups-a']);
        await form.submit();
        expect(kpiApi.createKpi).toHaveBeenCalledTimes(1);
    });

    it('edits an existing KPI by its own code and rejects an end month before the start', async () => {
        const source = {
            code: 'focus',
            name: 'Focus',
            unit: 'money',
            additive: true,
            factSource: 'turnover',
            filters: [{ dimension: 'brand', setCode: 'brands-a', setName: 'Brands A' }],
            validFrom: '2026-03-01T00:00:00.000Z',
            validTo: null,
        } as unknown as SalesPlanKpi;
        const form: SalesPlanKpiForm = mount(() => useSalesPlanKpiForm(source));
        await settle();
        expect(form.editing).toBe(true);
        expect(form.draft.value.setCodes).toEqual(['brands-a']);
        form.draft.value.validToMonth = '2026-02';
        expect(form.errors.value.range).toBe('endBeforeStart');
        expect(await form.submit()).toBeNull();
        form.draft.value.validToMonth = '2026-12';
        await form.submit();
        expect(kpiApi.updateKpi).toHaveBeenCalledTimes(1);
        expect(kpiApi.createKpi).not.toHaveBeenCalled();
    });
});

describe('adding slice members', () => {
    beforeEach(() => {
        sliceApi.addSliceMembers.mockReset().mockResolvedValue(undefined);
        sliceApi.searchSliceSubjects.mockReset().mockResolvedValue([]);
    });

    it('needs at least one member, starts them from the current month with no end and clears after', async () => {
        const form: AddSliceMembers = mount(() =>
            useAddSliceMembers(
                () => 's1',
                () => 'brand',
            ),
        );
        expect(await form.submit()).toBe(false);
        expect(form.pickedError.value).toBe('none');
        form.pick({ subjectId: 'b1', name: 'Brand 1', path: '', depth: 0 });
        form.pick({ subjectId: 'b1', name: 'Brand 1', path: '', depth: 0 });
        form.pick({ subjectId: 'b2', name: 'Brand 2', path: '', depth: 0 });
        expect(form.picked.value).toHaveLength(2);
        vi.useFakeTimers().setSystemTime(new Date('2026-12-15T10:00:00Z'));
        expect(await form.submit()).toBe(true);
        vi.useRealTimers();
        expect(sliceApi.addSliceMembers).toHaveBeenCalledWith('s1', [
            { subjectId: 'b1', validFrom: '2026-12-01', validTo: null },
            { subjectId: 'b2', validFrom: '2026-12-01', validTo: null },
        ]);
        expect(form.picked.value).toEqual([]);
    });

    it('starts members in the local month, not the UTC one', async () => {
        const form: AddSliceMembers = mount(() =>
            useAddSliceMembers(
                () => 's1',
                () => 'brand',
            ),
        );
        form.pick({ subjectId: 'b1', name: 'Brand 1', path: '', depth: 0 });
        const zone = process.env.TZ;
        process.env.TZ = 'Asia/Bangkok';
        vi.useFakeTimers().setSystemTime(new Date('2026-11-30T20:00:00Z'));
        try {
            await form.submit();
        } finally {
            vi.useRealTimers();
            if (zone === undefined) delete process.env.TZ;
            else process.env.TZ = zone;
        }
        expect(sliceApi.addSliceMembers).toHaveBeenCalledWith('s1', [
            { subjectId: 'b1', validFrom: '2026-12-01', validTo: null },
        ]);
    });

    it('keeps the choice and says so when the server refuses (an overlap)', async () => {
        sliceApi.addSliceMembers.mockRejectedValue(new Error('overlap'));
        const form: AddSliceMembers = mount(() =>
            useAddSliceMembers(
                () => 's1',
                () => 'brand',
            ),
        );
        form.pick({ subjectId: 'b1', name: 'Brand 1', path: '', depth: 0 });
        expect(await form.submit()).toBe(false);
        expect(form.failed.value).toBe(true);
        expect(form.picked.value).toHaveLength(1);
    });
});

describe('create slice set', () => {
    it('checks the name and the dimension before sending and leaves the code to the server', async () => {
        sliceApi.createSliceSet.mockReset().mockResolvedValue({ code: 'focus-brands' });
        const form: CreateSliceSetForm = mount(() => useCreateSliceSet());
        expect(await form.submit()).toBeNull();
        expect(form.errors.value).toEqual({
            name: 'nameRequired',
            dimension: 'dimensionRequired',
        });
        form.name.value = 'Focus brands';
        form.dimension.value = 'brand';
        expect(await form.submit()).toBe('focus-brands');
        expect(sliceApi.createSliceSet).toHaveBeenCalledWith('Focus brands', 'brand');
    });
});
