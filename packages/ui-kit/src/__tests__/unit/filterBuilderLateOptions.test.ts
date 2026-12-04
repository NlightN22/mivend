// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { mount } from '@vue/test-utils';
import MvFilterBuilder from '../../components/MvFilterBuilder/MvFilterBuilder.vue';
import MvFilterEditor from '../../components/MvFilterBuilder/MvFilterEditor.vue';
import type { FilterColumn } from '../../components/MvFilterBuilder/filterLogic';

const column = (options: FilterColumn['options']): FilterColumn => ({
    key: 'manager',
    label: 'Manager',
    type: 'select',
    options,
});

describe('filter builder with options that arrive late', () => {
    it('shows them in the editor that is already open', async () => {
        vi.stubGlobal('matchMedia', () => ({
            matches: false,
            addEventListener: vi.fn(),
            removeEventListener: vi.fn(),
        }));
        const wrapper = mount(MvFilterBuilder, {
            props: { columns: [column([])], modelValue: [] },
            global: { stubs: { teleport: true } },
        });
        await wrapper.find('[data-testid="filter-trigger"]').trigger('click');
        await wrapper.find('[data-testid="filter-column-manager"]').trigger('click');

        await wrapper.setProps({ columns: [column([{ value: '1', label: 'First' }])] });

        expect(wrapper.findComponent(MvFilterEditor).props('column').options).toHaveLength(1);
    });
});
