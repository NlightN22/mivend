import type { ThresholdProgress } from './ladder-trace';
import type { PriceTraceCollector } from './price-trace';

export type DiscountConditionMetric = 'quantity' | 'amount' | 'unconditional';

export interface LoadedDiscountSetup {
    id: number;
    // The setup document uuid and the hash of its content: the source and version a decision trace records.
    erpId: string;
    contentHash: string;
    percent: number;
    allProducts: boolean;
    // 'filter' = members come from the evaluated filter terms, otherwise from the stored list.
    productMode: string;
    // Null or 'unconditional' (a named no-condition kind) = applies at any quantity and amount.
    metric: DiscountConditionMetric | null;
    conditionNumber: number | null;
}

export interface SetupEvaluation {
    rules: LoadedDiscountSetup[];
    // Per setup: which of the products in play (order lines + the priced one) are members.
    membersBySetup: Map<number, Set<string>>;
    // Per setup: members whose document line carries its own percent instead of the header one.
    percentBySetup?: Map<number, Map<string, number>>;
    productErpId: string | null;
    quantityByProductErpId: Map<string, number>;
    // Kopecks; the ERP threshold is in currency units.
    documentAmount: number;
    trace?: PriceTraceCollector;
}

// Several matching setups never stack: the highest percent wins, a negative one (markup) competes by max.
// A list setup behaves like an "all products" one restricted to its list: quantities sum over its members.
export function bestSetupPercent(input: SetupEvaluation): number | null {
    let best: number | null = null;
    for (const rule of input.rules) {
        const members = input.membersBySetup.get(rule.id);
        if (
            !rule.allProducts &&
            !(input.productErpId !== null && members?.has(input.productErpId))
        ) {
            continue;
        }
        const percent =
            (input.productErpId !== null &&
                input.percentBySetup?.get(rule.id)?.get(input.productErpId)) ||
            rule.percent;
        const progress = conditionProgress(rule, members, input);
        input.trace?.add({
            kind: 'setup',
            ruleId: rule.erpId,
            ruleVersion: rule.contentHash,
            percent,
            applicable: progress.met,
            reason: progress.met ? '' : 'condition-not-reached',
            have: progress.have,
            need: progress.need,
            metric: progress.metric,
        });
        if (!progress.met) continue;
        if (best === null || percent > best) best = percent;
    }
    return best;
}

function conditionProgress(
    rule: LoadedDiscountSetup,
    members: Set<string> | undefined,
    input: SetupEvaluation,
): ThresholdProgress {
    if (rule.metric === null || rule.metric === 'unconditional') return { met: true };
    const threshold = rule.conditionNumber ?? 0;
    if (rule.metric === 'amount') {
        const need = Math.round(threshold * 100);
        return {
            met: input.documentAmount >= need,
            have: input.documentAmount,
            need,
            metric: 'amount',
        };
    }
    if (rule.metric === 'quantity') {
        let have = 0;
        for (const [productErpId, lineQuantity] of input.quantityByProductErpId) {
            if (rule.allProducts || members?.has(productErpId)) have += lineQuantity;
        }
        return { met: have >= threshold, have, need: threshold, metric: 'quantity' };
    }
    return { met: true };
}
