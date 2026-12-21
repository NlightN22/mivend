import { documentRuleErpId } from './ladder-rules';
import type { BundleMechanic, GiftMechanic } from './quantity-mechanic';

export interface QuantityRuleSpec {
    erpId: string;
    percent: number;
    triggerProductErpId: string;
    triggerQuantity: number;
    giftProductErpId: string | null;
    giftQuantity: number | null;
}

// A gift is one rule; a bundle is one rule per part, the first keeping the document's rule id.
export function quantityRules(
    ruleErpId: string,
    mechanic: GiftMechanic | BundleMechanic,
    erpIds: Map<string, string>,
): QuantityRuleSpec[] {
    const erp = (id: string): string => erpIds.get(String(id)) as string;
    if ('parts' in mechanic) {
        return mechanic.parts.map((part, i) => ({
            erpId: i === 0 ? ruleErpId : `${ruleErpId}:part-${i + 1}`,
            percent: mechanic.percent,
            triggerProductErpId: erp(part.productId),
            triggerQuantity: part.quantity,
            giftProductErpId: null,
            giftQuantity: null,
        }));
    }
    return [
        {
            erpId: ruleErpId,
            percent: 100,
            triggerProductErpId: erp(mechanic.triggerProductId),
            triggerQuantity: mechanic.triggerQuantity,
            giftProductErpId: erp(mechanic.giftProductId),
            giftQuantity: mechanic.giftQuantity,
        },
    ];
}

export const partsOfDocument = <T extends { erpId: string }>(rules: T[], erpId: string): T[] =>
    rules.filter(r => documentRuleErpId(r.erpId) === documentRuleErpId(erpId));
