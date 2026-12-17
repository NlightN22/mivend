// @vitest-environment jsdom
import { flushPromises, mount } from '@vue/test-utils';
import { ref, shallowRef } from 'vue';
import { describe, expect, it, vi } from 'vitest';
import { i18n } from '../../i18n';
import MechanismTemplatePage from '../../pages/commercial-terms/MechanismTemplatePage.vue';

vi.mock('vue-router', () => ({
    useRoute: () => ({ path: '/commercial-terms/templates/tpl-1', params: { uuid: 'tpl-1' } }),
}));
vi.mock('../../stores/auth', () => ({ useAuthStore: () => ({ hasPermission: () => true }) }));
vi.mock('../../composables/useMechanismTemplatePage', () => ({
    NEW_TEMPLATE: 'new',
    useMechanismTemplatePage: () => ({
        template: shallowRef({
            key: 'tpl',
            version: 1,
            status: 'published',
            versions: [{ status: 'published' }],
        }),
        options: shallowRef({ fields: [] }),
        form: ref({ documentKinds: [] }),
        loading: ref(false),
        failed: ref(false),
        busy: ref(''),
        errors: ref([]),
        saved: ref(''),
        editable: ref(false),
        retire: vi.fn(),
    }),
}));

const dialog = (): Element | null => document.body.querySelector('[role="dialog"]');

vi.stubGlobal(
    'matchMedia',
    vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })),
);

describe('mechanism template retire confirmation', () => {
    it('is absent until Retire is clicked, then shown, and closes on cancel', async () => {
        const wrapper = mount(MechanismTemplatePage, {
            global: {
                plugins: [i18n],
                stubs: { TemplateForm: true, TemplateSummary: true, RouterLink: true },
            },
            attachTo: document.body,
        });
        await flushPromises();
        expect(dialog()).toBeNull();

        const retire = wrapper
            .findAll('button')
            .find(b => b.text() === i18n.global.t('mechanismTemplate.actions.retire'));
        await retire!.trigger('click');
        expect(dialog()).not.toBeNull();

        const cancel = [...document.body.querySelectorAll('[role="dialog"] button')].find(
            b => b.textContent?.trim() === i18n.global.t('common.cancel'),
        );
        (cancel as HTMLElement).click();
        await flushPromises();
        expect(dialog()).toBeNull();
        wrapper.unmount();
    });
});
