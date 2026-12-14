// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import MvSelect from '../../components/MvSelect/MvSelect.vue';
import MvMultiSelect from '../../components/MvMultiSelect/MvMultiSelect.vue';
import MvTextarea from '../../components/MvTextarea/MvTextarea.vue';
import MvDateField from '../../components/MvDateField/MvDateField.vue';

window.matchMedia ??= ((query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
})) as unknown as typeof window.matchMedia;

const OPTIONS = [
    { value: 'a', label: 'A' },
    { value: 'b', label: 'B' },
];

describe('field error state', () => {
    it('marks a native select invalid only while error is set', async () => {
        const wrapper = mount(MvSelect, { props: { modelValue: '', options: OPTIONS } });
        expect(wrapper.classes()).not.toContain('mv-select--error');
        expect(wrapper.attributes('aria-invalid')).toBeUndefined();
        await wrapper.setProps({ error: true });
        expect(wrapper.classes()).toContain('mv-select--error');
        expect(wrapper.attributes('aria-invalid')).toBe('true');
    });

    it('marks the searchable select trigger invalid', () => {
        const many = Array.from({ length: 40 }, (_, i) => ({ value: `v${i}`, label: `V ${i}` }));
        const wrapper = mount(MvSelect, {
            props: { modelValue: '', options: many, error: true },
            global: { stubs: { Teleport: true } },
        });
        const trigger = wrapper.find('button');
        expect(trigger.classes()).toContain('mv-search-select__trigger--error');
        expect(trigger.attributes('aria-invalid')).toBe('true');
    });

    it('marks the multi select, the textarea and the date field', () => {
        expect(
            mount(MvMultiSelect, {
                props: { modelValue: [], options: OPTIONS, error: true },
            }).classes(),
        ).toContain('mv-multi-select--error');
        const area = mount(MvTextarea, { props: { modelValue: '', error: true } });
        expect(area.classes()).toContain('mv-textarea--error');
        expect(area.attributes('aria-invalid')).toBe('true');
        const date = mount(MvDateField, {
            props: { modelValue: '', error: true },
            global: { stubs: { Teleport: true } },
        });
        expect(date.find('input').classes()).toContain('mv-date-field__input--invalid');
    });

    it('sends what is typed into the textarea', async () => {
        const wrapper = mount(MvTextarea, { props: { modelValue: '' } });
        await wrapper.find('textarea').setValue('why');
        expect(wrapper.emitted('update:modelValue')?.[0]).toEqual(['why']);
    });
});
