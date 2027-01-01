import { adminApi } from './client';
import { dynamicsWindow } from './salesDynamics';
import { OwnOrderFrequencyDocument, type OwnOrderFrequencyQuery } from './generated/graphql';

export type OrderFrequency = OwnOrderFrequencyQuery['ownOrderFrequency'];
export type OrderFrequencyCustomer = OrderFrequency['customers'][number];

export async function fetchOrderFrequency(limit?: number): Promise<OrderFrequency> {
    const { from, to } = dynamicsWindow();
    return (await adminApi(OwnOrderFrequencyDocument, { input: { from, to, limit } }))
        .ownOrderFrequency;
}
