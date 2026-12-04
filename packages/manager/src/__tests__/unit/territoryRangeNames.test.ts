// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mount } from '@vue/test-utils';
import { i18n, setLocale } from '../../i18n';
import { draftFromRule, type TerritoryRuleItem } from '../../api/territoryProductRules';

vi.mock('../../api/territoryProduct', () => ({
    facetValuesByIds: vi.fn(async (ids: string[]) =>
        ids.map(id => ({ id, label: `Value ${id}`, facetId: '9', facetName: 'Viscosity' })),
    ),
    fetchCharacteristicKeys: vi.fn(async () => []),
    collectionsByIds: vi.fn(async (ids: string[]) => ids.map(id => ({ id, label: `Group ${id}` }))),
    brandsByIds: vi.fn(async (ids: string[]) => ids.map(id => ({ id, label: `Brand ${id}` }))),
    productsByIds: vi.fn(async () => []),
}));

import { facetValuesByIds } from '../../api/territoryProduct';
import { useRangeLabels } from '../../composables/useRangeLabels';
import TerritoryRuleSummary from '../../components/territories/TerritoryRuleSummary.vue';

const rule: TerritoryRuleItem = {
    id: '1',
    exclude: false,
    validFrom: '2026-12-01',
    validTo: null,
    filter: {
        collectionIds: ['3'],
        manufacturerIds: ['12'],
        properties: null,
        characteristics: null,
        namePart: null,
        productIds: null,
    },
};

describe('names of a saved rule', () => {
    beforeEach(async () => {
        await setLocale('en');
    });

    it('resolves the group and brand ids to names, never leaving an id', async () => {
        const labels = useRangeLabels();
        await labels.resolve([draftFromRule(rule)]);
        expect(labels.names.collections['3']).toBe('Group 3');
        expect(labels.names.brands['12']).toBe('Brand 12');
    });

    it('shows the names in the summary', async () => {
        const labels = useRangeLabels();
        await labels.resolve([draftFromRule(rule)]);
        const text = mount(TerritoryRuleSummary, {
            props: { rule, labels },
            global: { plugins: [i18n] },
        }).text();
        expect(text).toContain('Group 3');
        expect(text).toContain('Brand 12');
        expect(text).not.toContain('#12');
    });

    it('reads only the property values a rule holds, by id, never the whole directory', async () => {
        const labels = useRangeLabels();
        vi.mocked(facetValuesByIds).mockClear();
        await labels.resolve([draftFromRule(rule)]);
        expect(facetValuesByIds).toHaveBeenCalledWith([]);
        const withProperties = { ...rule, filter: { ...rule.filter, properties: [['5']] } };
        await labels.resolve([draftFromRule(withProperties)]);
        expect(facetValuesByIds).toHaveBeenLastCalledWith(['5']);
        expect(labels.valueName('5')).toBe('Viscosity: Value 5');
        expect(labels.facetOf(['5'])).toEqual({ id: '9', label: 'Viscosity' });
    });
});
