// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import { ref } from 'vue';
import MvBatchResultTable from '../../components/MvBatchResultTable/MvBatchResultTable.vue';
import { UI_LABELS_KEY } from '../../utils/uiLabels';

const props = {
    rows: [{ targetId: '1', label: 'A', outcome: 'applied', reasonCode: null, message: null }],
    counters: { total: 1, applied: 1, skipped: 0, failed: 0 },
};

describe('MvBatchResultTable row result', () => {
    it('shows the translated result of a row, not the English default', () => {
        const wrapper = mount(MvBatchResultTable, {
            props,
            global: { provide: { [UI_LABELS_KEY as symbol]: ref({ applied: 'Применено' }) } },
        });
        expect(wrapper.find('tbody').text()).toContain('Применено');
        expect(wrapper.find('tbody').text()).not.toContain('Applied');
    });

    it('falls back to English without provided labels', () => {
        const wrapper = mount(MvBatchResultTable, { props });
        expect(wrapper.find('tbody').text()).toContain('Applied');
    });
});
