// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { i18n, setLocale } from '../../i18n';

const api = vi.hoisted(() => ({ transition: vi.fn(), templates: vi.fn() }));
vi.mock('../../api/rebate', () => ({
    fetchRebateTemplates: api.templates,
    transitionRebate: api.transition,
    saveRebateDraft: vi.fn(),
    rebateErrorParts: (e: unknown) => {
        const found = /rebate\.([A-Z_]+)/.exec(e instanceof Error ? e.message : '');
        return found ? { code: found[1], issues: [] } : null;
    },
}));
vi.mock('../../composables/useCurrency', async () => {
    const { ref } = await import('vue');
    return { useCurrency: () => ({ currencyCode: ref('RUB') }) };
});

import PartnerRebateActions from '../../components/partners/PartnerRebateActions.vue';

const agreement = (status: string) => ({ uuid: 'a1', status, version: 1 }) as never;
const mountWith = (status: string | null) =>
    mount(PartnerRebateActions, {
        props: { partnerUuid: 'p1', agreement: status ? agreement(status) : null },
        global: { plugins: [i18n] },
    });
const labels = (w: ReturnType<typeof mountWith>): string[] =>
    w.findAll('button').map(b => b.text());

describe('rebate actions', () => {
    beforeEach(() => {
        setLocale('en');
        api.transition.mockReset();
        api.templates.mockReset();
    });

    it('offers creation only without a live agreement and the moves each state allows', () => {
        expect(labels(mountWith(null))).toEqual(['New agreement']);
        expect(labels(mountWith('ended'))).toEqual(['New agreement']);
        expect(labels(mountWith('draft'))).toEqual(['Edit the draft', 'Send for approval']);
        expect(labels(mountWith('active'))).toEqual(['Suspend', 'End']);
        expect(labels(mountWith('suspended'))).toEqual(['Resume', 'End']);
        expect(labels(mountWith('approval'))).toEqual([]);
    });

    it('asks before a move, sends it once confirmed and tells the page to reload', async () => {
        api.transition.mockResolvedValue(undefined);
        const w = mountWith('active');
        await w.findAll('button')[1].trigger('click');
        expect(api.transition).not.toHaveBeenCalled();
        expect(w.get('[data-testid=rebate-confirm]').text()).toContain('cannot be resumed');
        await w.findAll('button')[1].trigger('click');
        await flushPromises();
        expect(api.transition).toHaveBeenCalledWith('a1', 'end');
        expect(w.emitted('changed')).toHaveLength(1);
    });

    it('says why a refused move failed and does not reload', async () => {
        api.transition.mockRejectedValue(new Error('rebate.BAD_TRANSITION'));
        const w = mountWith('draft');
        await w.findAll('button')[1].trigger('click');
        await w.findAll('button')[1].trigger('click');
        await flushPromises();
        expect(w.get('[data-testid=rebate-action-error]').text()).toContain('cannot move');
        expect(w.emitted('changed')).toBeUndefined();
    });
});
