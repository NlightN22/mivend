const KINDS = [
    'price.below-floor',
    'discount.above-limit',
    'discount.grant',
    'credit.limit-exceeded',
    'credit.term-extension',
    'contract.credit-change',
];

export function requestKindKey(item: { type: string; approvalType?: string | null }): string {
    const kind = item.type === 'reservation' ? 'reservation' : (item.approvalType ?? '');
    const known = kind === 'reservation' || KINDS.includes(kind);
    return `externalApprovals.order.requestKind.${known ? kind.replace(/[.-]/g, '_') : 'other'}`;
}
