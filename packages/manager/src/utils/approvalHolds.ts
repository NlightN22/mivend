import { describeConsequence, type FindingConsequence } from './findingConsequence';
import type { OrderCheckFinding } from './orderCheckMessages';
import { tr } from './lazyLabels';

const CHECK_OF_KIND: Record<string, string> = {
    'price.below-floor': 'order.below-floor-price',
    'credit.limit-exceeded': 'credit.limit',
};
const RELEASED = ['approved', 'not-required', 'cancelled'];

// A warning whose approval still holds the order is shown as what it does: it blocks the ERP send.
export function applyApprovalHolds(
    consequences: Map<string, FindingConsequence>,
    findings: OrderCheckFinding[],
    requests: { approvalType?: string | null; state: string }[],
): Map<string, FindingConsequence> {
    const held = new Set(
        requests
            .filter(r => !RELEASED.includes(r.state))
            .map(r => CHECK_OF_KIND[r.approvalType ?? '']),
    );
    if (!held.size) return consequences;
    const result = new Map(consequences);
    for (const finding of findings) {
        if (!held.has(finding.checkCode)) continue;
        result.set(finding.id, {
            ...describeConsequence('block'),
            label: tr('orderLines.consequence.heldUntilApproved'),
        });
    }
    return result;
}
