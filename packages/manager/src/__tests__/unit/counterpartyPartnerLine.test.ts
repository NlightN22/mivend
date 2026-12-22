// @vitest-environment jsdom
import { mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createMemoryHistory, createRouter } from 'vue-router';

import CounterpartyPartnerLine from '../../components/customers/CounterpartyPartnerLine.vue';
import { partnerLineState } from '../../utils/counterpartyCard';
import { i18n } from '../../i18n';

const rights = new Set<string>();

vi.mock('../../stores/auth', () => ({
    useAuthStore: () => ({ hasPermission: (name: string) => rights.has(name) }),
}));
vi.mock('../../components/partners/CreatePartnerLink.vue', () => ({
    default: { template: '<button data-testid="create-stub" />' },
}));

function render(current: { id: string | null; name: string | null } | null) {
    const router = createRouter({ history: createMemoryHistory(), routes: [] });
    return mount(CounterpartyPartnerLine, {
        props: { counterpartyId: '5', current },
        global: { plugins: [router, i18n] },
    });
}

beforeEach(() => {
    rights.clear();
    rights.add('ReadPartners');
});

describe('partnerLineState', () => {
    it('tells no partner, a visible partner and a hidden one apart', () => {
        expect(partnerLineState(null, true)).toBe('none');
        expect(partnerLineState(undefined, true)).toBe('none');
        expect(partnerLineState({ id: '3' }, true)).toBe('visible');
        expect(partnerLineState({ id: null }, true)).toBe('hidden');
        expect(partnerLineState({ id: '3' }, false)).toBe('hidden');
    });
});

describe('counterparty partner line', () => {
    it('links a visible partner by name', () => {
        const w = render({ id: '3', name: 'partner-a' });
        const a = w.find('a');
        expect(a.text()).toBe('partner-a');
        expect(a.attributes('href')).toBe('/partners/3');
        expect(w.find('[data-testid="create-stub"]').exists()).toBe(false);
    });

    it('says not available for a partner outside the visibility, without a name or link', () => {
        const w = render({ id: null, name: null });
        expect(w.find('[data-testid="partner-line-hidden"]').exists()).toBe(true);
        expect(w.find('a').exists()).toBe(false);
        expect(w.find('[data-testid="create-stub"]').exists()).toBe(false);
    });

    it('says not available when the viewer lacks the partner right', () => {
        rights.clear();
        const w = render({ id: '3', name: 'partner-a' });
        expect(w.find('[data-testid="partner-line-hidden"]').exists()).toBe(true);
        expect(w.text()).not.toContain('partner-a');
    });

    it('says no partner and offers creation', () => {
        const w = render(null);
        expect(w.find('[data-testid="partner-line-none"]').exists()).toBe(true);
        expect(w.find('[data-testid="create-stub"]').exists()).toBe(true);
    });
});
