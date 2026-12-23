import type { LadderScale, LadderStep } from '@mivend/plugin-rebate';

// Portal-created rules get their registry entry from DiscountGrantService (approval flow).
// upsert/bulkUpsert must skip upsertFromRule, or it creates a duplicate entry.
export const isPortalOrigin = (erpId: string): boolean =>
    !!erpId && (erpId.startsWith('portal-') || erpId.startsWith('seed-grant-'));

// One rule set per price type: `<id>:type-<code>`, then the step or part suffix; codes are generated, never contain ':'.
export const MAX_PRICE_TYPES = 50;

const STEP_SUFFIX = /(:type-[^:]+)?(:(step|part)-\d+)?$/;

// The chosen types, the first one being the document's own; one value or none means a single-type document.
export const priceTypesOf = (input: {
    priceTypeCode: string;
    priceTypeCodes?: string[] | null;
}): string[] => {
    const all = [input.priceTypeCode, ...(input.priceTypeCodes ?? [])];
    return [...new Set(all)];
};

export const typedRuleErpId = (ruleErpId: string, priceTypeCode: string): string =>
    `${ruleErpId}:type-${priceTypeCode}`;

// The document a rule belongs to: every step of one ladder answers the same value.
export const documentRuleErpId = (ruleErpId: string): string => ruleErpId.replace(STEP_SUFFIX, '');

export interface LadderRuleSpec {
    erpId: string;
    percent: number;
    minWeightKg: number | null;
    minAmount: number | null;
}

const spec = (erpId: string, metric: string, step: LadderStep): LadderRuleSpec => ({
    erpId,
    percent: step.percent,
    minWeightKg: metric === 'weight' ? step.threshold : null,
    minAmount: metric === 'amount' ? step.threshold : null,
});

// Top step first: it keeps the document's own rule id and carries the grant of the whole ladder.
export function ladderRules(ruleErpId: string, ladder: LadderScale): LadderRuleSpec[] {
    return ladder.steps
        .map((step, i) =>
            spec(
                i === ladder.steps.length - 1 ? ruleErpId : `${ruleErpId}:step-${i + 1}`,
                ladder.metric,
                step,
            ),
        )
        .reverse();
}
