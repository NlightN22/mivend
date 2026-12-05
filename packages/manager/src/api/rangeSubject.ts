import type { TerritoryProductRuleInput } from './generated/graphql';
import {
    fetchTerritoryRules,
    fetchDraftProducts,
    previewTerritoryRules,
    setTerritoryRules,
    type DraftProductPage,
} from './territoryProduct';
import { fetchNextEffectiveDate } from './territories';
import {
    fetchSliceDraftProducts,
    fetchSliceProducts,
    fetchSliceRuleDates,
    fetchSliceRules,
    previewSliceRules,
    setSliceRules,
} from './sliceRules';
import {
    fetchControlDraftProducts,
    fetchControlRules,
    previewControlRules,
    setControlRules,
} from './territoryProductControl';
import type { RangePreview, TerritoryRuleItem } from './territoryProductRules';

// What the rules belong to: a product territory, the controlled range of a sales channel or a KPI product set.
export interface RangeSubject {
    kind: 'territory' | 'channel' | 'sliceSet';
    id: string;
}

type Page = { search: string; skip: number; take: number };

export interface RangeApi {
    // The day a change starts by default; without it the person picks any day or leaves it for today.
    nextDate?: () => Promise<string>;
    // Product sets change by whole months; null = any month.
    earliestDate?: () => Promise<string | null>;
    // The products the saved rules match, where the saved state can be browsed.
    savedProducts?: (page: Page) => Promise<DraftProductPage>;
    fetchRules: () => Promise<TerritoryRuleItem[]>;
    preview: (rules: TerritoryProductRuleInput[], validFrom: string) => Promise<RangePreview>;
    set: (rules: TerritoryProductRuleInput[], validFrom: string) => Promise<void>;
    products: (
        rules: TerritoryProductRuleInput[],
        validFrom: string,
        page: Page,
    ) => Promise<DraftProductPage>;
}

export function rangeApi(subject: RangeSubject): RangeApi {
    const { id } = subject;
    if (subject.kind === 'sliceSet') {
        return {
            fetchRules: () => fetchSliceRules(id),
            preview: (rules, from) => previewSliceRules(id, rules, from),
            set: (rules, from) => setSliceRules(id, rules, from),
            products: (rules, from, page) => fetchSliceDraftProducts(id, rules, from, page),
            savedProducts: page => fetchSliceProducts(id, page),
            nextDate: async () => (await fetchSliceRuleDates(id)).defaultStart,
            earliestDate: async () => (await fetchSliceRuleDates(id)).earliestStart,
        };
    }
    return subject.kind === 'territory'
        ? {
              fetchRules: () => fetchTerritoryRules(id),
              // The server dates a territory change itself.
              preview: rules => previewTerritoryRules(id, rules),
              set: rules => setTerritoryRules(id, rules),
              products: (rules, _from, page) => fetchDraftProducts(id, rules, page),
              nextDate: () => fetchNextEffectiveDate(id),
          }
        : {
              fetchRules: () => fetchControlRules(id),
              preview: (rules, from) => previewControlRules(id, rules, from),
              set: (rules, from) => setControlRules(id, rules, from),
              products: (rules, from, page) => fetchControlDraftProducts(id, rules, from, page),
          };
}
