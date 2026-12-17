// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { mount, type VueWrapper } from '@vue/test-utils';
import type { BonusProgram } from '../../pages/bonuses/useProgramProgress';
import { i18n, setLocale } from '../../i18n';
import ProgramAcceptance from '../../pages/bonuses/ProgramAcceptance.vue';

const program = (over: Record<string, unknown>): BonusProgram =>
    ({
        uuid: 'p1',
        number: '501',
        termsVersion: 3,
        acceptedTermsVersion: null,
        needsAcceptance: true,
        currency: 'RUB',
        periodFrom: '2027-01-01',
        periodTo: '2027-12-31',
        goalAmount: 500000,
        limitAmount: null,
        ...over,
    }) as unknown as BonusProgram;

const mountIt = (p: BonusProgram, extra: Record<string, unknown> = {}): VueWrapper =>
    mount(ProgramAcceptance, {
        props: { program: p, acceptedAt: null, busy: false, error: null, ...extra },
        global: { plugins: [i18n] },
        attachTo: document.body,
    });

describe('program acceptance card', () => {
    beforeEach(() => {
        setLocale('en');
        document.body.innerHTML = '';
    });

    it('asks for acceptance, says accrual starts after it, and confirms before sending', async () => {
        const w = mountIt(program({}));
        expect(w.text()).toContain('need your acceptance');
        expect(w.text()).toContain('starts to accrue after you accept');
        await w.get('[data-testid=program-accept]').trigger('click');
        expect(document.body.textContent).toContain('program 501, version 3');
        expect(w.emitted('accept')).toBeUndefined();
        const terms =
            document.querySelector('[data-testid=program-accept-terms]')?.textContent ?? '';
        expect(terms).toContain('Period:');
        expect(terms).toContain('Goal:');
        expect(terms).not.toContain('Bonus cap');
        (document.querySelector('[data-testid=program-accept-confirm]') as HTMLElement).click();
        expect(w.emitted('accept')).toHaveLength(1);
    });

    it('shows the accepted version, with the date right after accepting', () => {
        const later = mountIt(program({ needsAcceptance: false, acceptedTermsVersion: 3 }));
        expect(later.text()).toContain('Terms accepted, version 3');
        expect(later.find('[data-testid=program-accept]').exists()).toBe(false);
        const now = mountIt(program({ needsAcceptance: false, acceptedTermsVersion: 3 }), {
            acceptedAt: '2027-01-05T10:00:00.000Z',
        });
        expect(now.text()).toMatch(/Accepted .*, version 3/);
    });

    it('translates the error by code and falls back to the generic text', () => {
        expect(mountIt(program({}), { error: 'TERMS_VERSION_CHANGED' }).text()).toContain(
            'The terms changed',
        );
        expect(mountIt(program({}), { error: 'SOMETHING_ELSE' }).text()).toContain(
            'could not be accepted',
        );
    });
});
