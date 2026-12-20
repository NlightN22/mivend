// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mount, type VueWrapper } from '@vue/test-utils';
import type { BonusProgram } from '../../pages/bonuses/useProgramProgress';
import { i18n, setLocale } from '../../i18n';
import ProgramRejoin from '../../pages/bonuses/ProgramRejoin.vue';

const acting = vi.hoisted(() => ({ value: false }));
vi.mock('../../composables/useActingMode', () => ({
    useActingMode: () => ({ isActing: acting }),
}));

const program = (over: Record<string, unknown>): BonusProgram =>
    ({
        uuid: 'p1',
        number: '501',
        participation: 'exited',
        exitedOn: '2027-03-01',
        canRejoin: false,
        rejoinFrom: null,
        ...over,
    }) as unknown as BonusProgram;

const mountIt = (p: BonusProgram, error: string | null = null): VueWrapper =>
    mount(ProgramRejoin, {
        props: { program: p, busy: false, error },
        global: { plugins: [i18n] },
        attachTo: document.body,
    });

describe('program rejoin block', () => {
    beforeEach(() => {
        setLocale('en');
        document.body.innerHTML = '';
        acting.value = false;
    });

    it('shows the exit and the day an application becomes possible, without a button', () => {
        const w = mountIt(program({ rejoinFrom: '2027-03-02' }));
        expect(w.get('[data-testid=program-exited]').text()).toContain('You left');
        expect(w.text()).toContain('apply again from');
        expect(w.find('[data-testid=program-apply]').exists()).toBe(false);
    });

    it('sends the comment only after the confirmation', async () => {
        const w = mountIt(program({ canRejoin: true }));
        await w.get('[data-testid=program-apply]').trigger('click');
        expect(w.emitted('apply')).toBeUndefined();
        const box = document.body.querySelector('textarea') as HTMLTextAreaElement;
        box.value = 'back';
        box.dispatchEvent(new Event('input'));
        document.body.querySelector<HTMLElement>('[data-testid=program-apply-confirm]')?.click();
        expect(w.emitted('apply')).toEqual([['back']]);
    });

    it('shows when a declined application can be filed again', () => {
        const w = mountIt(
            program({
                participation: 'declined',
                reapplyAfter: '2027-03-05T10:00:00.000Z',
            }),
        );
        expect(w.text()).toContain('after');
        expect(w.find('[data-testid=program-apply]').exists()).toBe(false);
    });

    it('offers no application to staff acting as the customer', () => {
        acting.value = true;
        const w = mountIt(program({ canRejoin: true }));
        expect(w.find('[data-testid=program-apply]').exists()).toBe(false);
    });

    it('shows the review and refusal states, and a known error text', () => {
        expect(mountIt(program({ participation: 'approval' })).text()).toContain('under review');
        expect(mountIt(program({ participation: 'declined' })).text()).toContain('declined');
        const w = mountIt(program({}), 'REJOIN_TOO_EARLY');
        expect(w.get('[data-testid=program-apply-error]').text()).toContain('too early');
    });
});
