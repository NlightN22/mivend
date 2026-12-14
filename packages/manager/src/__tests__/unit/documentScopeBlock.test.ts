// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, defineComponent, h, nextTick, reactive, ref } from 'vue';

const api = vi.hoisted(() => ({
    fetchSavedScope: vi.fn(),
    draftOfTree: vi.fn(),
    fetchTermsScopeUuid: vi.fn(),
    save: vi.fn(),
}));
vi.mock('../../api/scopeSaved', () => api);
vi.mock('../../api/documentScope', () => api);
vi.mock('../../stores/auth', () => ({ useAuthStore: () => ({ hasPermission: () => true }) }));
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }));
vi.mock('@mivend/ui-kit', () => ({ MvCheckbox: {}, MvNotice: {} }));
vi.mock('../../components/scope-builder/ScopeBuilder.vue', () => ({
    default: defineComponent({
        setup(_props, { expose }) {
            expose({ save: api.save });
            return () => h('div');
        },
    }),
}));

import DocumentScopeBlock from '../../components/document-scope/DocumentScopeBlock.vue';
import { blankDocumentScope, everyoneDraft } from '../../utils/documentScope';

const settle = async (): Promise<void> => {
    for (let i = 0; i < 5; i += 1) await nextTick();
    await new Promise(resolve => setTimeout(resolve, 0));
};

describe('the scope block of a renewal', () => {
    beforeEach(() => {
        api.fetchTermsScopeUuid.mockImplementation(async (id: string) => `uuid-${id}`);
        api.fetchSavedScope.mockResolvedValue({ tree: {}, version: 1 });
        api.draftOfTree.mockResolvedValue(everyoneDraft());
        api.save.mockResolvedValue(true);
    });

    it('starts from the previous scope and saves over the copy the draft already holds', async () => {
        const state = reactive(blankDocumentScope());
        const block = ref<{ save: (id: string) => Promise<void> } | null>(null);
        createApp({
            render: () => h(DocumentScopeBlock, { ref: block, state, sourceId: 'old' }),
        }).mount(document.createElement('div'));
        await settle();

        expect(state).toMatchObject({ enabled: true, hasSaved: true, draft: everyoneDraft() });
        await block.value?.save('new');
        expect(api.save).toHaveBeenCalledWith(
            { ownerType: 'special-terms', ownerUuid: 'uuid-new' },
            1,
        );
    });
});
