// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { i18n, setLocale } from '../../i18n';

const api = vi.hoisted(() => ({ owner: vi.fn() }));
vi.mock('../../api/partnerOwner', () => ({
    fetchPartnerOwner: api.owner,
    setPartnerOwner: vi.fn(),
    clearPartnerOwner: vi.fn(),
}));
vi.mock('../../api/partners', () => ({
    fetchResponsibleCandidates: vi.fn().mockResolvedValue([]),
    partnerErrorKey: (_e: unknown, fallback: string) => fallback,
}));

import PartnerResponsible from '../../components/partners/PartnerResponsible.vue';

const card = (over: Record<string, unknown> = {}): Record<string, unknown> => ({
    ownerAdministratorId: '4',
    ownerName: 'Ann Example',
    source: 'territory',
    positionName: null,
    since: null,
    territoryName: 'North',
    visibleVia: 'team',
    history: [],
    ...over,
});
const mountBlock = (canEdit: boolean): ReturnType<typeof mount> =>
    mount(PartnerResponsible, {
        props: { partner: { id: '7' } as never, canEdit },
        global: { plugins: [i18n] },
    });

describe('partner account owner block', () => {
    beforeEach(() => setLocale('en'));

    it('shows the inherited owner, its territory and how the caller reaches the partner', async () => {
        api.owner.mockResolvedValue(card());
        const wrapper = mountBlock(false);
        await flushPromises();
        expect(wrapper.text()).toContain('Ann Example');
        expect(wrapper.text()).toContain('Inherited from the primary territory North');
        expect(wrapper.get('[data-testid=partner-owner-scope]').text()).toBe(
            'Visible: partner of your team',
        );
        expect(wrapper.text()).not.toContain('Change owner');
    });

    it('shows the individual assignment with its history and offers the change to an editor', async () => {
        api.owner.mockResolvedValue(
            card({
                source: 'override',
                positionName: 'Ann Example',
                since: '2026-12-01',
                history: [
                    {
                        id: '1',
                        positionName: 'Ann Example',
                        validFrom: '2026-12-01',
                        validTo: null,
                        changedByName: 'Boss',
                    },
                ],
            }),
        );
        const wrapper = mountBlock(true);
        await flushPromises();
        expect(wrapper.text()).toContain('Individual assignment: Ann Example');
        expect(wrapper.text()).toContain('Change owner');
        await wrapper
            .findAll('button')
            .find(b => b.text() === 'History')!
            .trigger('click');
        expect(wrapper.get('[data-testid=partner-owner-history]').text()).toContain('by Boss');
    });

    it('marks a vacant position instead of falling back to the territory', async () => {
        api.owner.mockResolvedValue(
            card({
                ownerAdministratorId: null,
                ownerName: null,
                source: 'override',
                positionName: 'P',
                since: '2026-12-01',
            }),
        );
        const wrapper = mountBlock(false);
        await flushPromises();
        expect(wrapper.text()).toContain('Vacant position');
    });
});
