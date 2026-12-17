import { adminApi } from './client';
import { OrderBenefitsDocument, type OrderBenefitsQuery } from './generated/graphql';

export type OrderBenefits = OrderBenefitsQuery['orderBenefits'];
export type AppliedBenefit = OrderBenefits['applied'][number];

const KINDS: readonly string[] = ['list', 'personal', 'marketing', 'volume', 'promo'];

export async function fetchOrderBenefits(orderId: string): Promise<OrderBenefits> {
    return (await adminApi(OrderBenefitsDocument, { orderId })).orderBenefits;
}

export function benefitKindKey(kind: string): string {
    return `orderBenefits.kind.${KINDS.includes(kind) ? kind : 'personal'}`;
}

export function roundedPercent(percent: number): number {
    return Number(percent.toFixed(2));
}
