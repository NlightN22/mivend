// @vitest-environment jsdom
import { mount, type VueWrapper } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';

import MvMonthField from '../../components/MvMonthField/MvMonthField.vue';

window.matchMedia ??= ((query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
})) as typeof window.matchMedia;

const open = async (props: Record<string, unknown>): Promise<VueWrapper> => {
    const wrapper = mount(MvMonthField, {
        props: { modelValue: '', ...props },
        attachTo: document.body,
    });
    await wrapper.find('button').trigger('click');
    return wrapper;
};

describe('MvMonthField', () => {
    it('emits the ISO year-month when a full month is typed', async () => {
        const wrapper = mount(MvMonthField, { props: { modelValue: '' } });
        await wrapper.find('input').setValue('032027');
        expect(wrapper.emitted('update:modelValue')).toEqual([['2027-03']]);
    });

    it('flags a month that does not exist and emits nothing', async () => {
        const wrapper = mount(MvMonthField, { props: { modelValue: '' } });
        await wrapper.find('input').setValue('132027');
        expect(wrapper.emitted('update:modelValue')).toBeUndefined();
        expect(wrapper.find('input').attributes('aria-invalid')).toBe('true');
    });

    it('emits an empty value when the text is erased', async () => {
        const wrapper = mount(MvMonthField, { props: { modelValue: '2027-03' } });
        await wrapper.find('input').setValue('');
        expect(wrapper.emitted('update:modelValue')).toEqual([['']]);
    });

    it('picks a month from the grid of the shown year and closes', async () => {
        const wrapper = await open({ modelValue: '2027-03' });
        const cell = document.body.querySelector('[data-month="2027-05"]') as HTMLElement;
        cell.click();
        expect(wrapper.emitted('update:modelValue')).toEqual([['2027-05']]);
        await wrapper.vm.$nextTick();
        expect(document.body.querySelector('[data-testid="month-field-panel"]')).toBeNull();
        wrapper.unmount();
    });

    it('disables months outside min and max', async () => {
        const wrapper = await open({ modelValue: '2027-03', min: '2027-02', max: '2027-04' });
        const cell = (m: string): HTMLButtonElement =>
            document.body.querySelector(`[data-month="${m}"]`) as HTMLButtonElement;
        expect(cell('2027-01').disabled).toBe(true);
        expect(cell('2027-03').disabled).toBe(false);
        expect(cell('2027-05').disabled).toBe(true);
        wrapper.unmount();
    });

    it('offers Clear only for an optional field that has a value', async () => {
        const wrapper = await open({ modelValue: '2027-03', clearable: false });
        expect(document.body.textContent).not.toContain('Clear');
        wrapper.unmount();
    });
});
