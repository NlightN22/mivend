// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount, RouterLinkStub } from '@vue/test-utils';
import { i18n, setLocale } from '../../i18n';

const api = vi.hoisted(() => ({ transition: vi.fn(), publish: vi.fn() }));
vi.mock('../../api/rebate', () => ({
    transitionRebate: api.transition,
    publishRebate: api.publish,
    rebateErrorParts: (e: unknown) => {
        const found = /rebate\.([A-Z_]+)/.exec(e instanceof Error ? e.message : '');
        return found ? { code: found[1], issues: [] } : null;
    },
}));

import PartnerRebateActions from '../../components/partners/PartnerRebateActions.vue';
import RebateTransitionBar from '../../components/commercial-terms/RebateTransitionBar.vue';

const global = { plugins: [i18n], stubs: { RouterLink: RouterLinkStub } };
const agreement = (status: string) => ({ uuid: 'a1', status, version: 1 }) as never;
const card = (status: string | null) =>
    mount(PartnerRebateActions, {
        props: { partnerUuid: 'p1', partnerId: '7', agreement: status ? agreement(status) : null },
        global,
    });
const bar = (status: string, extra: Record<string, unknown> = {}) =>
    mount(RebateTransitionBar, { props: { uuid: 'a1', status, ...extra }, global });
const labels = (w: ReturnType<typeof bar>): string[] => w.findAll('button').map(b => b.text());

describe('rebate moves', () => {
    beforeEach(() => {
        setLocale('en');
        api.transition.mockReset();
        api.publish.mockReset();
    });

    it('offers the moves each state allows', () => {
        expect(labels(bar('draft'))).toEqual(['Send for approval']);
        expect(labels(bar('active'))).toEqual(['Suspend', 'End']);
        expect(labels(bar('suspended'))).toEqual(['Resume', 'End']);
        expect(labels(bar('approval'))).toEqual([]);
    });

    it('offers the client publication only on the page and only after approval', () => {
        expect(labels(bar('active', { withPublish: true }))).toEqual([
            'Suspend',
            'End',
            'Show to the client',
        ]);
        expect(labels(bar('draft', { withPublish: true }))).toEqual(['Send for approval']);
        expect(labels(bar('ended', { withPublish: true, publishedToClient: true }))).toEqual([
            'Hide from the client',
        ]);
    });

    it('asks before a move, sends it once confirmed and tells the page to reload', async () => {
        api.transition.mockResolvedValue(undefined);
        const w = bar('active');
        await w.findAll('button')[1].trigger('click');
        expect(api.transition).not.toHaveBeenCalled();
        expect(w.get('[data-testid=rebate-confirm]').text()).toContain('cannot be resumed');
        await w.findAll('button')[1].trigger('click');
        await flushPromises();
        expect(api.transition).toHaveBeenCalledWith('a1', 'end');
        expect(w.emitted('changed')).toHaveLength(1);
    });

    it('publishes to the client through its own mutation', async () => {
        api.publish.mockResolvedValue(undefined);
        const w = bar('active', { withPublish: true });
        await w.get('[data-testid=rebate-publish]').trigger('click');
        await w.findAll('button')[1].trigger('click');
        await flushPromises();
        expect(api.publish).toHaveBeenCalledWith('a1', true);
        expect(api.transition).not.toHaveBeenCalled();
    });

    it('says why a refused move failed and does not reload', async () => {
        api.transition.mockRejectedValue(new Error('rebate.BAD_TRANSITION'));
        const w = bar('draft');
        await w.findAll('button')[0].trigger('click');
        await w.findAll('button')[1].trigger('click');
        await flushPromises();
        expect(w.get('[data-testid=rebate-action-error]').text()).toContain('cannot move');
        expect(w.emitted('changed')).toBeUndefined();
    });
});

describe('the partner card actions', () => {
    const hrefs = (w: ReturnType<typeof card>): string[] =>
        w.findAllComponents(RouterLinkStub).map(l => String(l.props('to')));

    it('links a new agreement for a partner without a live one, carrying the partner', () => {
        expect(hrefs(card(null))).toEqual([
            '/commercial-terms/rebate-agreements/new?partner=p1&partnerId=7',
        ]);
        expect(hrefs(card('ended'))[0]).toContain('/new?partner=p1');
    });

    it('links the agreement page of the current agreement instead of opening a form', () => {
        const w = card('draft');
        expect(hrefs(w)).toEqual(['/commercial-terms/rebate-agreements/a1']);
        expect(w.text()).toContain('Edit the draft');
        expect(card('active').text()).toContain('Open the agreement');
    });
});
