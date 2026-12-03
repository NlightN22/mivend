// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import MvInlineEditField from '../../components/MvInlineEditField/MvInlineEditField.vue';

const mountField = (save: (value: string) => Promise<void>, canEdit = true) =>
    mount(MvInlineEditField, {
        props: { modelValue: 'Region A', canEdit, save, errorText: 'Not saved' },
    });

describe('MvInlineEditField', () => {
    it('shows the value, and the pencil only to a viewer who may edit', () => {
        expect(mountField(vi.fn(), true).find('button').exists()).toBe(true);
        const readOnly = mountField(vi.fn(), false);
        expect(readOnly.find('button').exists()).toBe(false);
        expect(readOnly.text()).toBe('Region A');
    });

    it('opens an input on the pencil and saves the trimmed value on Enter', async () => {
        const save = vi.fn(async () => undefined);
        const wrapper = mountField(save);
        await wrapper.find('button').trigger('click');
        const input = wrapper.find('input');
        expect((input.element as HTMLInputElement).value).toBe('Region A');
        await input.setValue('  Region B ');
        await input.trigger('keydown.enter');
        await flushPromises();
        expect(save).toHaveBeenCalledWith('Region B');
        expect(wrapper.find('input').exists()).toBe(false);
    });

    it('cancels on Esc without saving, and does not save an unchanged or empty value', async () => {
        const save = vi.fn(async () => undefined);
        const wrapper = mountField(save);
        await wrapper.find('button').trigger('click');
        await wrapper.find('input').trigger('keydown.esc');
        expect(wrapper.find('input').exists()).toBe(false);
        await wrapper.find('button').trigger('click');
        await wrapper.find('input').trigger('keydown.enter');
        expect(wrapper.find('input').exists()).toBe(false);
        await wrapper.find('button').trigger('click');
        await wrapper.find('input').setValue('   ');
        await wrapper.find('input').trigger('keydown.enter');
        await flushPromises();
        expect(wrapper.find('input').exists()).toBe(true);
        expect(save).not.toHaveBeenCalled();
    });

    it('stays open and shows the error when the save fails', async () => {
        const save = vi.fn(async () => {
            throw new Error('boom');
        });
        const wrapper = mountField(save);
        await wrapper.find('button').trigger('click');
        await wrapper.find('input').setValue('Region B');
        await wrapper.find('input').trigger('keydown.enter');
        await flushPromises();
        expect(wrapper.find('input').exists()).toBe(true);
        expect(wrapper.text()).toContain('Not saved');
    });
});
