// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mount, type VueWrapper } from '@vue/test-utils';
import { nextTick } from 'vue';
import MvFilterPicker from '../../components/MvFilterBuilder/MvFilterPicker.vue';
import MvFilterEditor from '../../components/MvFilterBuilder/MvFilterEditor.vue';
import { referenceColumn } from '../../components/MvFilterBuilder/filterReference';
import {
    NOT_SPECIFIED_VALUE,
    type FilterSuggest,
} from '../../components/MvFilterBuilder/filterBuilderTypes';

const OPTIONS = Array.from({ length: 14 }, (_, i) => ({
    value: `v${i}`,
    label: `Item ${String(i).padStart(2, '0')}`,
    hint: String(i),
}));

const rows = (w: VueWrapper): string[] =>
    w.findAll('[data-testid="filter-suggestion"]').map(r => r.attributes('data-value')!);

function mountPicker(props: Record<string, unknown>): VueWrapper {
    return mount(MvFilterPicker, {
        props: { modelValue: [], testid: 'filter-value', ...props },
        attachTo: document.body,
    });
}

describe('MvFilterPicker', () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it('takes focus on mount only when asked, so a toolbar picker does not steal it', async () => {
        const plain = mountPicker({ options: OPTIONS });
        expect(document.activeElement).not.toBe(plain.find('input').element);
        const asked = mountPicker({ options: OPTIONS, autofocus: true });
        expect(document.activeElement).toBe(asked.find('input').element);
        plain.unmount();
        asked.unmount();
    });

    it('shows the first 10 local options on open with a capped note', async () => {
        const w = mountPicker({ options: OPTIONS });
        await w.find('input').trigger('focus');
        expect(rows(w)).toHaveLength(10);
        expect(w.find('[data-testid="filter-picker-capped"]').exists()).toBe(true);
    });

    it('filters locally by the typed query, yo-insensitive', async () => {
        const w = mountPicker({ options: [{ value: 'a', label: 'Ёлка' }, ...OPTIONS] });
        await w.find('input').setValue('елка');
        expect(rows(w)).toEqual(['a']);
        await w.find('input').setValue('qxqxqx');
        expect(w.find('[data-testid="filter-picker-empty"]').exists()).toBe(true);
    });

    it('picks several values and emits the list; picked ones leave the list', async () => {
        const w = mountPicker({ options: OPTIONS });
        await w.find('input').trigger('focus');
        await w.findAll('[data-testid="filter-suggestion"]')[0]!.trigger('mousedown');
        expect(w.emitted('update:modelValue')![0]).toEqual([['v0']]);
        await w.setProps({ modelValue: ['v0', 'v1'] });
        expect(rows(w)).not.toContain('v0');
        expect(w.findAll('[data-testid="filter-picked"]')).toHaveLength(2);
    });

    it('removes a picked chip', async () => {
        const w = mountPicker({ options: OPTIONS, modelValue: ['v3'] });
        await w.find('[data-testid="filter-picked"] button').trigger('click');
        expect(w.emitted('update:modelValue')![0]).toEqual([[]]);
    });

    it('offers Not specified first for a nullable column and picks the sentinel', async () => {
        const w = mountPicker({ options: OPTIONS, nullable: true });
        await w.find('input').trigger('focus');
        expect(rows(w)[0]).toBe(NOT_SPECIFIED_VALUE);
        await w.findAll('[data-testid="filter-suggestion"]')[0]!.trigger('mousedown');
        expect(w.emitted('update:modelValue')![0]).toEqual([[NOT_SPECIFIED_VALUE]]);
        await w.setProps({ modelValue: [NOT_SPECIFIED_VALUE] });
        expect(rows(w)).not.toContain(NOT_SPECIFIED_VALUE);
    });

    it('navigates with arrows, picks with Enter and closes with Escape', async () => {
        const w = mountPicker({ options: OPTIONS });
        const input = w.find('input');
        await input.trigger('focus');
        await input.trigger('keydown', { key: 'ArrowDown' });
        await input.trigger('keydown', { key: 'ArrowDown' });
        await input.trigger('keydown', { key: 'Enter' });
        expect(w.emitted('update:modelValue')![0]).toEqual([['v1']]);
        await input.trigger('keydown', { key: 'Escape' });
        expect(rows(w)).toEqual([]);
    });

    it('loads the first items from the server lookup on open, without typing', async () => {
        const suggest = vi.fn<FilterSuggest>(async () => ['Alpha', 'Beta']);
        const w = mountPicker({ suggest });
        await w.find('input').trigger('focus');
        await vi.advanceTimersByTimeAsync(0);
        await nextTick();
        expect(suggest).toHaveBeenCalledWith('', expect.any(AbortSignal));
        expect(rows(w)).toEqual(['Alpha', 'Beta']);
    });

    it('debounces typing, aborts the stale request and drops its late answer', async () => {
        const signals: AbortSignal[] = [];
        const resolvers: ((v: string[]) => void)[] = [];
        const suggest: FilterSuggest = (_p, signal) => {
            signals.push(signal);
            return new Promise(resolve => resolvers.push(resolve));
        };
        const w = mountPicker({ suggest });
        await vi.advanceTimersByTimeAsync(0);
        const base = signals.length;
        const input = w.find('input');
        await input.setValue('a');
        await vi.advanceTimersByTimeAsync(300);
        await input.setValue('ab');
        expect(signals[base]!.aborted).toBe(true);
        await vi.advanceTimersByTimeAsync(300);
        resolvers[base + 1]!(['ab fresh']);
        await vi.advanceTimersByTimeAsync(0);
        resolvers[base]!(['a stale']);
        await vi.advanceTimersByTimeAsync(0);
        await nextTick();
        expect(rows(w)).toEqual(['ab fresh']);
    });

    it('marks a full server page as capped', async () => {
        const suggest: FilterSuggest = async () => Array.from({ length: 10 }, (_, i) => `n${i}`);
        const w = mountPicker({ suggest });
        await w.find('input').trigger('focus');
        await vi.advanceTimersByTimeAsync(0);
        await nextTick();
        expect(w.find('[data-testid="filter-picker-capped"]').exists()).toBe(true);
    });

    it('loads the group lookup when the operator switches to in group', async () => {
        const lookup = vi.fn<FilterSuggest>(async () => ['Customers']);
        const groups = vi.fn<FilterSuggest>(async () => ['Group A']);
        const column = referenceColumn({
            key: 'customer',
            label: 'Customer',
            lookup,
            exclude: true,
            contains: false,
            groups: { lookup: groups },
        });
        const w = mount(MvFilterEditor, { props: { column }, attachTo: document.body });
        await vi.advanceTimersByTimeAsync(0);
        expect(lookup).toHaveBeenCalled();
        await w.find('select').setValue('inGroup');
        await vi.advanceTimersByTimeAsync(0);
        await nextTick();
        expect(groups).toHaveBeenCalledWith('', expect.any(AbortSignal));
        expect(rows(w)).toEqual(['Group A']);
    });
});
