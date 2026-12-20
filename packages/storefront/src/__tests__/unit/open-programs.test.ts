// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import type { OpenProgram } from '../../pages/bonuses/useOpenPrograms';
import { i18n, setLocale } from '../../i18n';
import OpenPrograms from '../../pages/bonuses/OpenPrograms.vue';

const open = (over: Record<string, unknown> = {}): OpenProgram =>
    ({
        uuid: 'o1',
        number: '601',
        currency: 'RUB',
        periodFrom: '2027-01-01',
        periodTo: '2027-12-31',
        metric: 'turnover',
        goalAmount: null,
        limitAmount: null,
        assortment: null,
        scale: [{ threshold: 100000, ratePercent: 2 }],
        ...over,
    }) as unknown as OpenProgram;

const mountIt = (programs: OpenProgram[]): ReturnType<typeof mount> =>
    mount(OpenPrograms, { props: { programs }, global: { plugins: [i18n] } });

describe('open programs', () => {
    beforeEach(() => setLocale('en'));

    it('renders nothing without programs', () => {
        expect(mountIt([]).find('[data-testid=open-programs]').exists()).toBe(false);
    });

    it('lists the terms, tells to contact the manager and has no join button', () => {
        const w = mountIt([open({ limitAmount: 500000 })]);
        expect(w.text()).toContain('Program 601');
        expect(w.text()).toContain('contact your manager');
        expect(w.text()).toContain('Bonus cap');
        expect(w.find('button').exists()).toBe(false);
    });
});
