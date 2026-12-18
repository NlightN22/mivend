// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mount } from '@vue/test-utils';
import { createMemoryHistory, createRouter } from 'vue-router';
import { createPinia, setActivePinia } from 'pinia';
import { i18n, setLocale } from '../../i18n';
import en from '../../i18n/en/commercialTerms';
import ru from '../../i18n/ru/commercialTerms';
import { COMMERCIAL_APPROVAL_KINDS, approvalKindKey } from '../../utils/commercialApprovalKinds';
import CommercialAuthorityPage from '../../pages/commercial-terms/CommercialAuthorityPage.vue';

const mountPage = async (locale: 'en' | 'ru') => {
    vi.stubGlobal('matchMedia', () => ({
        matches: false,
        addEventListener: () => {},
        removeEventListener: () => {},
    }));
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

afterEach(() => vi.unstubAllGlobals());

describe('commercial authority page', () => {
    it('says the limits live in the approvals service and lists every request kind with its facts', async () => {
        const wrapper = await mountPage('en');
        expect(wrapper.get('[data-testid="authority-intro"]').text()).toContain('decision tables');
        const rows = wrapper.get('[data-testid="authority-kinds"]').findAll('li');
        expect(rows).toHaveLength(Object.keys(en.authority.kinds).length);
        expect(rows[0].text()).toContain('cost of the concession');
    });

    it(
        'has the same kinds and facts in both languages and is translated',
        { timeout: 30000 },
        async () => {
            expect(Object.keys(ru.authority.kinds)).toEqual(Object.keys(en.authority.kinds));
            expect(Object.keys(ru.authority.factsByKind)).toEqual(Object.keys(en.authority.kinds));
            const wrapper = await mountPage('ru');
            expect(wrapper.text()).toContain('таблицах решений');
        },
    );
});

describe('commercial approval kinds', () => {
    it('are all kinds of the request contract, and each has a label and facts in both languages', () => {
        const schema = JSON.parse(
            readFileSync(
                resolve(
                    __dirname,
                    '../../../../plugins/external-approvals/src/request-contract/approval-request.schema.json',
                ),
                'utf8',
            ),
        ) as { properties: { approvalType: { enum: string[] } } };
        for (const code of COMMERCIAL_APPROVAL_KINDS) {
            expect(schema.properties.approvalType.enum).toContain(code);
            expect(Object.keys(en.authority.kinds)).toContain(approvalKindKey(code));
            expect(Object.keys(ru.authority.factsByKind)).toContain(approvalKindKey(code));
        }
    });
});
