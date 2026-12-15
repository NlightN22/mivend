// @vitest-environment jsdom
import { mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { createI18n } from 'vue-i18n';

const session = vi.hoisted(() => ({ value: null as { administratorName: string } | null }));
vi.mock('../../stores/acting', () => ({
    useActingStore: () => ({
        get session() {
            return session.value;
        },
        get isActing() {
            return session.value !== null;
        },
    }),
}));
vi.mock('../../pages/account/useSettingsProfile', async () => {
    const { ref } = await import('vue');
    return {
        useSettingsProfile: () => ({
            form: ref({ firstName: 'Acme', lastName: '', phoneNumber: '' }),
            email: ref('acting-7@acting.invalid'),
            pointId: ref(''),
            points: ref([]),
            loading: ref(false),
            saving: ref(false),
            save: vi.fn(),
        }),
    };
});

import { actingRedirect } from '../../router/actingGate';
import SettingsProfile from '../../pages/account/SettingsProfile.vue';

const i18n = createI18n({
    legacy: false,
    locale: 'en',
    missing: key => key,
    messages: { en: {} } as never,
});

beforeEach(() => {
    setActivePinia(createPinia());
    session.value = null;
});

describe('actingRedirect', () => {
    it.each(['/set-password', '/confirm-email', '/verify', '/two-factor-recovery'])(
        'sends %s home during an acting session',
        path => {
            session.value = { administratorName: 'Manager' };
            expect(actingRedirect(path)).toBe('/');
        },
    );

    it('leaves the same pages alone without an acting session, and other pages alone with one', () => {
        expect(actingRedirect('/set-password')).toBeNull();
        session.value = { administratorName: 'Manager' };
        expect(actingRedirect('/cart')).toBeNull();
    });
});

describe('profile settings during acting', () => {
    const mountProfile = () => mount(SettingsProfile, { global: { plugins: [i18n] } });

    it('shows the login address to the customer themselves', () => {
        expect(mountProfile().find('input[type=email]').exists()).toBe(true);
    });

    it('never shows the login address of the person acted for', () => {
        session.value = { administratorName: 'Manager' };
        const wrapper = mountProfile();
        expect(wrapper.find('input[type=email]').exists()).toBe(false);
        expect(wrapper.html()).not.toContain('acting.invalid');
    });
});
