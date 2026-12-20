// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mount } from '@vue/test-utils';
import type { OpenProgram } from '../../pages/bonuses/useOpenPrograms';
import { i18n, setLocale } from '../../i18n';
const acting = vi.hoisted(() => ({ value: false }));
vi.mock('../../composables/useActingMode', () => ({
    useActingMode: () => ({ isActing: acting }),
}));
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
        canApply: true,
        scale: [{ threshold: 100000, ratePercent: 2 }],
        ...over,
    }) as unknown as OpenProgram;

const mountIt = (programs: OpenProgram[]): ReturnType<typeof mount> =>
    mount(OpenPrograms, {
        attachTo: document.body,
        props: { programs, applying: null, applyError: {} },
        global: { plugins: [i18n] },
    });

describe('open programs', () => {
    beforeEach(() => {
        setLocale('en');
        document.body.innerHTML = '';
        acting.value = false;
    });

    it('renders nothing without programs', () => {
        expect(mountIt([]).find('[data-testid=open-programs]').exists()).toBe(false);
    });

    it('lists the terms and files an application with the comment after the confirmation', async () => {
        const w = mountIt([open({ limitAmount: 500000 })]);
        expect(w.text()).toContain('Program 601');
        expect(w.text()).toContain('Bonus cap');
        expect(w.text()).not.toContain('through your manager');
        await w.get('[data-testid=program-apply]').trigger('click');
        expect(w.emitted('apply')).toBeUndefined();
        const box = document.body.querySelector('textarea') as HTMLTextAreaElement;
        box.value = 'hello';
        box.dispatchEvent(new Event('input'));
        document.body.querySelector<HTMLElement>('[data-testid=program-apply-confirm]')?.click();
        expect(w.emitted('apply')).toEqual([[expect.objectContaining({ uuid: 'o1' }), 'hello']]);
    });

    it('leaves a programme with a goal per participant to the manager', () => {
        const w = mountIt([open({ canApply: false })]);
        expect(w.text()).toContain('through your manager');
        expect(w.find('[data-testid=program-apply]').exists()).toBe(false);
    });

    it('offers no application to staff acting as the customer', () => {
        acting.value = true;
        expect(mountIt([open()]).find('[data-testid=program-apply]').exists()).toBe(false);
    });
});
