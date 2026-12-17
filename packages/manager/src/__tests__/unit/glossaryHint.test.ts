// @vitest-environment jsdom
import { mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import { createI18n } from 'vue-i18n';
import GlossaryHint from '../../components/GlossaryHint.vue';
import enGlossary from '../../i18n/en/glossary';
import ruGlossary from '../../i18n/ru/glossary';

vi.stubGlobal(
    'matchMedia',
    vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })),
);

const TERMS = ['partner', 'counterparty', 'site', 'portalUser', 'portalAccess'] as const;

describe('glossary hint', () => {
    it('has a name and a definition in both languages for every term', () => {
        for (const term of TERMS) {
            for (const glossary of [enGlossary, ruGlossary]) {
                expect(glossary[term].name.length).toBeGreaterThan(0);
                expect(glossary[term].short.length).toBeGreaterThan(0);
            }
        }
        expect(Object.keys(ruGlossary).sort()).toEqual(Object.keys(enGlossary).sort());
    });

    it('labels the button with the term and shows its definition when opened', async () => {
        const i18n = createI18n({
            legacy: false,
            locale: 'ru',
            messages: { en: { glossary: enGlossary }, ru: { glossary: ruGlossary } } as never,
        });
        const wrapper = mount(GlossaryHint, {
            props: { term: 'partner' },
            global: { plugins: [i18n] },
            attachTo: document.body,
        });
        const button = wrapper.get('[data-testid=help-hint-button]');
        expect(button.attributes('aria-label')).toBe('Что такое «Партнёр»?');
        await button.trigger('click');
        expect(document.body.textContent).toContain(ruGlossary.partner.short);
        wrapper.unmount();
    });
});
