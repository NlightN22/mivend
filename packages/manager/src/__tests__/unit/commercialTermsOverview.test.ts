// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, defineComponent, h } from 'vue';

vi.mock('../../api/commercialTermsOverview', () => ({
    countSpecialTerms: vi.fn(),
    countMarketing: vi.fn(),
    countRebates: vi.fn(),
}));

import * as api from '../../api/commercialTermsOverview';
import { useCommercialTermsOverview } from '../../composables/useCommercialTermsOverview';

const n = (total: number) => ({ total, capped: false });
const only =
    (...rights: string[]) =>
    (right: string): boolean =>
        rights.includes(right);

function run(has: (p: string) => boolean): ReturnType<typeof useCommercialTermsOverview> {
    let state!: ReturnType<typeof useCommercialTermsOverview>;
    createApp(
        defineComponent({
            setup() {
                state = useCommercialTermsOverview(has);
                return () => h('div');
            },
        }),
    ).mount(document.createElement('div'));
    return state;
}

const flush = (): Promise<void> => new Promise(r => setTimeout(r, 0));

describe('commercial terms overview counters', () => {
    beforeEach(() => {
        vi.mocked(api.countSpecialTerms).mockResolvedValue({
            active: n(5),
            expiring: n(2),
            pending: n(0),
            belowFloor: n(0),
        });
        vi.mocked(api.countMarketing).mockResolvedValue({ active: n(3) });
        vi.mocked(api.countRebates).mockResolvedValue({
            active: n(7),
            ending: n(1),
            drafts: n(0),
        });
    });

    it('counts no agreements for a reader of rebates without partners', async () => {
        run(only('ReadRebate'));
        await flush();
        expect(api.countRebates).not.toHaveBeenCalled();
    });

    it('reads only the sources the user may open and hides empty attention rows', async () => {
        const state = run(only('ReadRebate', 'ReadPartners'));
        await flush();
        expect(api.countSpecialTerms).not.toHaveBeenCalled();
        expect(state.counters.value.map(c => [c.key, c.result?.total])).toEqual([['rebates', 7]]);
        expect(state.attention.value.map(a => a.labelKey)).toEqual([
            'commercialTerms.overview.attention.rebatesEnding',
        ]);
    });

    it('lists the terms in force below the floor price, with a link that filters them, and hides it at zero', async () => {
        vi.mocked(api.countSpecialTerms).mockResolvedValue({
            active: n(5),
            expiring: n(0),
            pending: n(0),
            belowFloor: n(3),
        });
        const state = run(only('ReadCatalog'));
        await flush();
        const row = state.attention.value.find(
            a => a.labelKey === 'commercialTerms.overview.attention.specialBelowFloor',
        );
        expect(row?.result?.total).toBe(3);
        expect(row?.path).toContain('/commercial-terms/special-terms?filters=');
        expect(decodeURIComponent(row?.path ?? '')).toContain('belowFloor');
        vi.mocked(api.countSpecialTerms).mockResolvedValue({
            active: n(5),
            expiring: n(0),
            pending: n(0),
            belowFloor: n(0),
        });
        const quiet = run(only('ReadCatalog'));
        await flush();
        expect(quiet.attention.value).toEqual([]);
    });

    it('marks a failed counter unavailable without losing the others', async () => {
        vi.mocked(api.countMarketing).mockRejectedValue(new Error('boom'));
        vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        const state = run(only('ReadRebate', 'ReadPartners', 'ReadCatalog'));
        await flush();
        const byKey = Object.fromEntries(state.counters.value.map(c => [c.key, c]));
        expect(byKey.marketing.failed).toBe(true);
        expect(byKey.specialTerms.result?.total).toBe(5);
        expect(byKey.rebates.result?.total).toBe(7);
    });
});
