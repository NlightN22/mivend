import type { TerritoryProductRuleInput } from './generated/graphql';
import {
    fetchTerritoryRules,
    fetchDraftProducts,
    previewTerritoryRules,
    setTerritoryRules,
    type DraftProductPage,
} from './territoryProduct';
import {
    fetchControlDraftProducts,
    fetchControlRules,
    previewControlRules,
    setControlRules,
} from './territoryProductControl';
import type { RangePreview, TerritoryRuleItem } from './territoryProductRules';

// What a range belongs to: a product territory, or the controlled range of a sales channel.
export interface RangeSubject {
    kind: 'territory' | 'channel';
    id: string;
}

type Page = { search: string; skip: number; take: number };

export interface RangeApi {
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
    return subject.kind === 'territory'
        ? {
              fetchRules: () => fetchTerritoryRules(id),
              preview: (rules, from) => previewTerritoryRules(id, rules, from),
              set: (rules, from) => setTerritoryRules(id, rules, from),
              products: (rules, from, page) => fetchDraftProducts(id, rules, from, page),
          }
        : {
              fetchRules: () => fetchControlRules(id),
              preview: (rules, from) => previewControlRules(id, rules, from),
              set: (rules, from) => setControlRules(id, rules, from),
              products: (rules, from, page) => fetchControlDraftProducts(id, rules, from, page),
          };
}
