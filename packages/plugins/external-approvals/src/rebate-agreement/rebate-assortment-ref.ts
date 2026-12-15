import type { AssortmentCounts, AssortmentTerms } from '@mivend/plugin-rebate';

export interface RebateAssortmentBlock {
    assortmentItems?: Array<{ kind: string; id: string; name: string }>;
    assortmentTarget?: number;
}

// The service knows an item by the same ERP id the document stores; absent for other metrics.
export const assortmentBlock = (terms: AssortmentTerms | null): RebateAssortmentBlock =>
    terms
        ? {
              assortmentItems: terms.items.map(({ kind, erpId, name }) => ({
                  kind,
                  id: erpId,
                  name: name.slice(0, 200),
              })),
              assortmentTarget: terms.target,
          }
        : {};

export const assortmentResult = (
    counts: AssortmentCounts | null,
): { assortment?: AssortmentCounts } => (counts ? { assortment: counts } : {});
