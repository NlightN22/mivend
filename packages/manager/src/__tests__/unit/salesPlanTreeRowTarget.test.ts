// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { i18n, setLocale } from '../../i18n';
import SalesPlanTreeRow from '../../components/sales-plans/SalesPlanTreeRow.vue';
import type { SalesPlanLine } from '../../api/salesPlans';

const line = {
    id: '1',
    kind: 'head',
    metric: 'turnover',
    subjectId: 'head-1',
    targetAmount: '0',
    amount: '0',
    allocated: '0',
    proposalAmount: null,
    totalBase: null,
    editable: true,
    proposable: false,
} as unknown as SalesPlanLine;

const targetCell = (pinnedAmount: number | null): string =>
    mount(SalesPlanTreeRow, {
        props: {
            node: { line, depth: 0, expanded: false },
            editing: false,
            count: false,
            pinnedAmount,
        },
        global: { plugins: [i18n] },
        attachTo: document.createElement('tbody'),
    })
        .findAll('td')[1]
        .text();

describe('SalesPlanTreeRow target', () => {
    beforeEach(() => {
        setLocale('en');
        setActivePinia(createPinia());
    });

    it('shows the amount assigned from above as the target while the line is still zero', () => {
        expect(targetCell(4700000)).toContain('47,000.00');
    });

    it('shows the stored target of a line nothing is assigned to', () => {
        expect(targetCell(null)).toContain('0.00');
    });
});
