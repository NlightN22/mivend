// @vitest-environment jsdom
import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import { createI18n } from 'vue-i18n';
import PlanningHowTo from '../../components/planning/PlanningHowTo.vue';
import en from '../../i18n/en/planningHowTo';
import ru from '../../i18n/ru/planningHowTo';

const stubs = {
    MvHelpHint: {
        template: '<div><p>{{ title }}</p><slot /></div>',
        props: ['label', 'title', 'text'],
    },
};

const mountHowTo = (locale: 'en' | 'ru'): ReturnType<typeof mount> =>
    mount(PlanningHowTo, {
        global: {
            plugins: [
                createI18n({
                    legacy: false,
                    locale,
                    messages: { en: { planningHowTo: en }, ru: { planningHowTo: ru } },
                }),
            ],
            stubs,
        },
    });

describe('PlanningHowTo', () => {
    it('both languages have the same number of steps', () => {
        expect(ru.steps).toHaveLength(en.steps.length);
    });

    it.each([
        ['en', en],
        ['ru', ru],
    ] as const)('lists every step in %s, in order', (locale, catalogue) => {
        const items = mountHowTo(locale).findAll('[data-testid="planning-how-to"] li');
        expect(items.map(item => item.text())).toEqual(catalogue.steps);
    });
});
