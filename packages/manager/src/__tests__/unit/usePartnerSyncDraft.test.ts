// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, nextTick } from 'vue';
import { mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { usePartnerSync } from '../../composables/usePartnerSync';
import { usePartnerSyncStore } from '../../stores/partnerSync';

vi.mock('../../api/territoryControl', () => ({ fetchCounterpartyGroups: async () => [] }));
vi.mock('../../api/partnerSync', () => ({
    MIN_SYNC_INTERVAL: 5,
    MAX_SYNC_INTERVAL: 1440,
    fetchPartnerSyncSettings: vi.fn(),
    savePartnerSyncSettings: vi.fn(),
    syncErrorKey: () => 'x',
}));

const stored = (erpId: string | null, intervalMinutes: number): unknown => ({
    group: erpId ? { erpId, name: erpId } : null,
    intervalMinutes,
});

function setup(): {
    form: ReturnType<typeof usePartnerSync>;
    store: ReturnType<typeof usePartnerSyncStore>;
} {
    const pinia = createPinia();
    setActivePinia(pinia);
    const store = usePartnerSyncStore();
    vi.spyOn(store, 'load').mockResolvedValue(undefined);
    let form!: ReturnType<typeof usePartnerSync>;
    mount(
        defineComponent({
            setup() {
                form = usePartnerSync('choose');
                return () => null;
            },
        }),
        { global: { plugins: [pinia] } },
    );
    return { form, store };
}

describe('partner sync draft', () => {
    afterEach(() => vi.restoreAllMocks());

    it('fills the form from the first load', async () => {
        const { form, store } = setup();
        store.settings = stored('group-a', 30) as never;
        await nextTick();
        expect(form.groupId.value).toBe('group-a');
        expect(form.interval.value).toBe('30');
    });

    it('does not overwrite a group or interval the user already chose', async () => {
        const { form, store } = setup();
        form.groupId.value = 'group-b';
        store.settings = stored('group-a', 30) as never;
        await nextTick();
        expect(form.groupId.value).toBe('group-b');
        expect(form.interval.value).toBe('30');
    });

    it('keeps a typed interval but still fills the untouched group', async () => {
        const { form, store } = setup();
        form.interval.value = '45';
        store.settings = stored('group-a', 30) as never;
        await nextTick();
        expect(form.interval.value).toBe('45');
        expect(form.groupId.value).toBe('group-a');
    });

    it('shows the stored state again after turning the sync off', async () => {
        const { form, store } = setup();
        form.groupId.value = 'group-b';
        vi.spyOn(store, 'save').mockImplementation(async () => {
            store.settings = stored(null, 15) as never;
            return true;
        });
        await form.turnOff();
        await nextTick();
        expect(form.groupId.value).toBe('');
        expect(form.interval.value).toBe('15');
    });

    it('keeps the unsaved input when the save fails and the settings are refreshed', async () => {
        const { form, store } = setup();
        store.settings = stored('group-a', 30) as never;
        await nextTick();
        form.groupId.value = 'group-b';
        form.interval.value = '45';
        vi.spyOn(store, 'save').mockResolvedValue(false);
        await form.submit();
        store.settings = stored('group-a', 30) as never;
        await nextTick();
        expect(form.groupId.value).toBe('group-b');
        expect(form.interval.value).toBe('45');
    });

    it('shows the stored state after a successful save', async () => {
        const { form, store } = setup();
        form.groupId.value = 'group-b';
        form.interval.value = '45';
        vi.spyOn(store, 'save').mockImplementation(async () => {
            store.settings = stored('group-b', 45) as never;
            return true;
        });
        await form.submit();
        await nextTick();
        store.settings = stored('group-c', 60) as never;
        await nextTick();
        expect(form.groupId.value).toBe('group-c');
        expect(form.interval.value).toBe('60');
    });
});
