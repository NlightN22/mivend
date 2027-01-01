import { adminApi } from './client';
import { dynamicsWindow } from './salesDynamics';
import {
    OwnSalesConcentrationDocument,
    type OwnSalesConcentrationQuery,
} from './generated/graphql';

export type SalesConcentration = OwnSalesConcentrationQuery['ownSalesConcentration'];
export type ConcentrationCurrency = SalesConcentration['currencies'][number];

export async function fetchSalesConcentration(): Promise<SalesConcentration> {
    const { from, to } = dynamicsWindow();
    return (await adminApi(OwnSalesConcentrationDocument, { input: { from, to } }))
        .ownSalesConcentration;
}
