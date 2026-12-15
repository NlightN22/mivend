// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import { createMemoryHistory, createRouter } from 'vue-router';
import { createPinia, setActivePinia } from 'pinia';
import { i18n, setLocale } from '../../i18n';
import en from '../../i18n/en/commercialTerms';
import ru from '../../i18n/ru/commercialTerms';
import CommercialAuthorityPage from '../../pages/commercial-terms/CommercialAuthorityPage.vue';

const mountPage = async (locale: 'en' | 'ru') => {
    setActivePinia(createPinia());
    await setLocale(locale);
    const router = createRouter({
        history: createMemoryHistory(),
        routes: [{ path: '/:p(.*)*', component: { template: '<i />' } }],
    });
    return mount(CommercialAuthorityPage, {
        global: { plugins: [i18n, router], stubs: { CommercialTermsTabs: true } },
    });
};

describe('commercial authority page', () => {
    it('says the limits live in the approvals service and lists every request kind with its facts', async () => {
        const wrapper = await mountPage('en');
        expect(wrapper.get('[data-testid="authority-intro"]').text()).toContain('decision tables');
        const rows = wrapper.get('[data-testid="authority-kinds"]').findAll('li');
        expect(rows).toHaveLength(Object.keys(en.authority.kinds).length);
        expect(rows[0].text()).toContain('cost of the concession');
    });

    it('has the same kinds and facts in both languages and is translated', async () => {
        expect(Object.keys(ru.authority.kinds)).toEqual(Object.keys(en.authority.kinds));
        expect(Object.keys(ru.authority.factsByKind)).toEqual(Object.keys(en.authority.kinds));
        const wrapper = await mountPage('ru');
        expect(wrapper.text()).toContain('таблицах решений');
    });
});
