// @vitest-environment jsdom
import { flushPromises, mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createMemoryHistory, createRouter } from 'vue-router';

import CreatePartnerLink from '../../components/partners/CreatePartnerLink.vue';
import { i18n } from '../../i18n';

const rights = new Set<string>();
const fetchCandidate = vi.fn();

vi.mock('../../stores/auth', () => ({
    useAuthStore: () => ({ hasPermission: (name: string) => rights.has(name) }),
}));
vi.mock('../../api/partnerCandidates', () => ({
    fetchPartnerCandidate: (id: string) => fetchCandidate(id),
}));

async function render() {
    const router = createRouter({ history: createMemoryHistory(), routes: [] });
    const w = mount(CreatePartnerLink, {
        props: { counterpartyId: '5' },
        global: { plugins: [router, i18n] },
    });
    await flushPromises();
    return w;
}

beforeEach(() => {
    rights.clear();
    fetchCandidate.mockReset().mockResolvedValue({ linked: false, taxIdDefect: false });
});

describe('create partner action on the counterparty card', () => {
    it('is disabled with the missing right named when the caller cannot edit partners', async () => {
        const w = await render();
        const blocked = w.find('[data-testid="permission-blocked"]');
        expect(blocked.exists()).toBe(true);
        expect(blocked.attributes('title')).toMatch(/\S/);
    });

    it('is enabled for a caller who can edit partners', async () => {
        rights.add('EditPartners');
        const w = await render();
        expect(w.find('[data-testid="permission-blocked"]').exists()).toBe(false);
        expect(w.find('[data-testid="create-partner-link"]').exists()).toBe(true);
    });

    it('is enabled for a holder of the narrow CreatePartner right alone', async () => {
        rights.add('CreatePartner');
        const w = await render();
        expect(w.find('[data-testid="permission-blocked"]').exists()).toBe(false);
        expect(w.find('[data-testid="create-partner-link"]').exists()).toBe(true);
    });

    it('is not offered when the candidate has a defect', async () => {
        fetchCandidate.mockResolvedValue({ linked: false, taxIdDefect: true });
        const w = await render();
        expect(w.find('[data-testid="create-partner-link"]').exists()).toBe(false);
        expect(w.find('[data-testid="permission-blocked"]').exists()).toBe(false);
    });
});
