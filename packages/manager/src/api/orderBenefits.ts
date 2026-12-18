import { adminApi } from './client';
import { OrderBenefitsDocument, type OrderBenefitsQuery } from './generated/graphql';

export type OrderBenefits = OrderBenefitsQuery['orderBenefits'];
export type AppliedBenefit = OrderBenefits['applied'][number];

export async function fetchOrderBenefits(orderId: string): Promise<OrderBenefits> {
    return (await adminApi(OrderBenefitsDocument, { orderId })).orderBenefits;
}

export function roundedPercent(percent: number): number {
    return Number(percent.toFixed(2));
}
