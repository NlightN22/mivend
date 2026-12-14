import type { DiscountRule } from './discount-rule.entity';
import { isPriceBenefit } from './discount-benefit';
import { facetKey } from './order-aggregates';
import { ruleVersion, type TraceCandidate, type TraceKind } from './price-trace';

export interface ThresholdProgress {
    met: boolean;
    have?: number;
    need?: number;
    metric?: TraceCandidate['metric'];
}

// A rule never sets both metrics; a rule with a threshold but no facet cannot be measured and never applies.
export function thresholdProgress(
    rule: DiscountRule,
    weightByFacet: Map<string, number>,
    amountByFacet: Map<string, number>,
): ThresholdProgress {
    if (rule.minWeightKg === null && rule.minAmount === null) return { met: true };
    if (rule.facetCode === null || rule.facetValueCode === null) return { met: false };
    const key = facetKey(rule.facetCode, rule.facetValueCode);
    const metric = rule.minWeightKg !== null ? 'weight' : 'amount';
    const [have, need] =
        metric === 'weight'
            ? [weightByFacet.get(key) ?? 0, rule.minWeightKg!]
            : [amountByFacet.get(key) ?? 0, Number(rule.minAmount ?? 0)];
    return { met: have >= need, have, need, metric };
}

export function ladderCandidate(
    rule: DiscountRule,
    kind: TraceKind,
    applicable: boolean,
    reason: string,
    progress?: ThresholdProgress,
): TraceCandidate {
    return {
        kind,
        ruleId: rule.erpId,
        ruleVersion: ruleVersion([
            rule.percent,
            rule.facetCode,
            rule.facetValueCode,
            rule.minWeightKg,
            rule.minAmount,
            rule.validFrom,
            rule.validTo,
            rule.triggerProductErpId,
            rule.triggerQuantity,
            rule.giftProductErpId,
            rule.giftQuantity,
            rule.operationKind,
            // Appended only for price benefits, so the versions of existing percent rules stay as they were.
            ...(isPriceBenefit(rule)
                ? [rule.benefitType, rule.fixedPrice, rule.currencyCode, rule.productIds]
                : []),
        ]),
        percent: rule.percent,
        applicable,
        reason,
        have: progress?.have,
        need: progress?.need,
        metric: progress?.metric,
    };
}
