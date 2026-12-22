// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { mount } from '@vue/test-utils';
import { i18n, setLocale } from '../../i18n';
import SpecialTermsFormScope from '../../components/special-terms/SpecialTermsFormScope.vue';
import { blankSpecialTermsForm } from '../../components/special-terms/specialTermsForm';

vi.stubGlobal(
    'matchMedia',
    vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })),
);

function scope(counterpartyIds: string[], total: number | null, errors = {}) {
    setLocale('en');
    return mount(SpecialTermsFormScope, {
        props: {
            form: { ...blankSpecialTermsForm(), partnerId: '4', counterpartyIds },
            search: '',
            errors,
            customerOptions: [],
            partner: { value: '4', label: 'partner-4' },
            partnerTotal: total,
        },
        global: { plugins: [i18n] },
    });
}

describe('special terms scope', () => {
    it('says it applies to all counterparties and hides the list until narrowed', async () => {
        const w = scope(['a', 'b', 'c'], 3);
        expect(w.get('[data-testid=special-terms-applies]').text()).toContain(
            'all 3 counterparties',
        );
        expect(w.find('#special-terms-field-counterpartyIds').exists()).toBe(false);

        await w.get('[data-testid=special-terms-narrow]').trigger('click');
        expect(w.find('#special-terms-field-counterpartyIds').exists()).toBe(true);
    });

    it('shows the list for a partial choice, a missing choice and an error', () => {
        expect(scope(['a'], 3).get('[data-testid=special-terms-applies]').text()).toContain(
            '1 of 3',
        );
        expect(scope([], null).find('#special-terms-field-counterpartyIds').exists()).toBe(true);
        expect(
            scope([], 250, { counterpartyIds: 'customersRequired' })
                .find('#special-terms-field-counterpartyIds')
                .exists(),
        ).toBe(true);
    });

    it('names the only counterparty without a narrowing control', () => {
        const w = scope(['a'], 1);
        expect(w.get('[data-testid=special-terms-applies]').text()).toContain('only counterparty');
        expect(w.find('[data-testid=special-terms-narrow]').exists()).toBe(false);
    });
});
