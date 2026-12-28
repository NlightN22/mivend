// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import { i18n, setLocale } from '../../i18n';
import CommitmentCutoffs from '../../components/contracts/CommitmentCutoffs.vue';

const commitment = (cutoffs: unknown[]): never =>
    ({ kind: 'amount', currency: 'RUB', cutoffs }) as never;
const row = (month: string, state: string, ratio: string | null): Record<string, unknown> => ({
    month,
    cutoffDate: month.replace('-01', '-25'),
    state,
    ratio,
    consumed: '250.000',
    planToDate: '300.000',
    projected: '400.000',
});
const mountIt = (cutoffs: unknown[]): ReturnType<typeof mount> =>
    mount(CommitmentCutoffs, {
        props: { commitment: commitment(cutoffs) },
        global: { plugins: [i18n] },
    });

describe('monthly cut-offs of a commitment', () => {
    beforeEach(async () => {
        await setLocale('en');
    });

    it('lists a row per month with the state and the percent of plan', () => {
        const w = mountIt([
            row('2026-03-01', 'BEHIND', '0.8333'),
            row('2026-04-01', 'GRACE', null),
        ]);
        const rows = w.findAll('[data-testid=cutoff-row]');
        expect(rows).toHaveLength(2);
        expect(rows[0].text()).toContain('March 2026');
        expect(rows[0].text()).toContain('Behind plan');
        expect(rows[0].text()).toContain('83%');
        expect(rows[1].text()).toContain('—');
    });

    it('shows nothing without cut-offs and words the month in ru', async () => {
        expect(mountIt([]).find('[data-testid=cutoffs]').exists()).toBe(false);
        await setLocale('ru');
        const w = mountIt([row('2026-03-01', 'ON_TRACK', '1.0200')]);
        expect(w.text()).toContain('Помесячные срезы');
        expect(w.text()).toContain('март 2026');
    });
});
