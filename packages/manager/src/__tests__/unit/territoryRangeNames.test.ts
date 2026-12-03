// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mount } from '@vue/test-utils';
import { i18n, setLocale } from '../../i18n';
import { draftFromRule, type TerritoryRuleItem } from '../../api/territoryProductRules';

vi.mock('../../api/territoryProduct', () => ({
    fetchRangeFacets: vi.fn(async () => []),
    fetchCharacteristicKeys: vi.fn(async () => []),
    collectionsByIds: vi.fn(async (ids: string[]) => ids.map(id => ({ id, label: `Group ${id}` }))),
    brandsByIds: vi.fn(async (ids: string[]) => ids.map(id => ({ id, label: `Brand ${id}` }))),
    productsByIds: vi.fn(async () => []),
}));

import { fetchRangeFacets } from '../../api/territoryProduct';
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

    it('reads the heavy property directory only for a rule that has property values', async () => {
        const labels = useRangeLabels();
        vi.mocked(fetchRangeFacets).mockClear();
        await labels.resolve([draftFromRule(rule)]);
        expect(fetchRangeFacets).not.toHaveBeenCalled();
        const withProperties = { ...rule, filter: { ...rule.filter, properties: [['5']] } };
        await labels.resolve([draftFromRule(withProperties)]);
        expect(fetchRangeFacets).toHaveBeenCalledTimes(1);
    });
});
