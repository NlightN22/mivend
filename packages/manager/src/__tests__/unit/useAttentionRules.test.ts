// @vitest-environment jsdom
import { flushPromises, mount } from '@vue/test-utils';
import { defineComponent } from 'vue';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { isValidAttentionValue, useAttentionRules } from '../../composables/useAttentionRules';

const fetchRules = vi.fn();
const saveRule = vi.fn();
vi.mock('../../api/exchangeAttentionRules', () => ({
    fetchAttentionRules: () => fetchRules(),
    saveAttentionRule: (code: string, value: number) => saveRule(code, value),
}));

const row = (value: number): Record<string, unknown> => ({
    code: 'outbox.retries-above',
    value,
    updatedAt: '2026-12-28T10:00:00.000Z',
});

function setup(): ReturnType<typeof useAttentionRules> {
    let state!: ReturnType<typeof useAttentionRules>;
    mount(
        defineComponent({
            setup() {
                state = useAttentionRules();
                return () => null;
            },
        }),
    );
    return state;
}

describe('useAttentionRules', () => {
    beforeEach(() => {
        fetchRules.mockReset().mockResolvedValue([row(5)]);
        saveRule.mockReset();
    });

    it.each([
        ['7', true],
        [' 12 ', true],
        ['100000', true],
        ['0', false],
        ['100001', false],
        ['1.5', false],
        ['-3', false],
        ['', false],
        ['abc', false],
    ])('validates %j as %s', (text, ok) => {
        expect(isValidAttentionValue(text)).toBe(ok);
    });

    it('loads rows into drafts and saves only a changed, valid draft', async () => {
        const s = setup();
        await flushPromises();
        expect(s.drafts.value['outbox.retries-above']).toBe('5');
        expect(s.isDirty('outbox.retries-above')).toBe(false);
        await s.save('outbox.retries-above');
        expect(saveRule).not.toHaveBeenCalled();
        s.drafts.value['outbox.retries-above'] = '0';
        await s.save('outbox.retries-above');
        expect(saveRule).not.toHaveBeenCalled();
        s.drafts.value['outbox.retries-above'] = '9';
        saveRule.mockResolvedValue(row(9));
        await s.save('outbox.retries-above');
        expect(saveRule).toHaveBeenCalledWith('outbox.retries-above', 9);
        expect(s.saved.value).toBe('outbox.retries-above');
        expect(s.isDirty('outbox.retries-above')).toBe(false);
    });

    it('keeps the draft and shows the server message when the save is refused', async () => {
        const s = setup();
        await flushPromises();
        s.drafts.value['outbox.retries-above'] = '9';
        saveRule.mockRejectedValue(new Error('Forbidden'));
        await s.save('outbox.retries-above');
        expect(s.saveError.value).toBe('Forbidden');
        expect(s.saved.value).toBeNull();
        expect(s.drafts.value['outbox.retries-above']).toBe('9');
    });

    it('flags a load failure', async () => {
        fetchRules.mockRejectedValue(new Error('down'));
        vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        const s = setup();
        await flushPromises();
        expect(s.loadFailed.value).toBe(true);
    });
});
