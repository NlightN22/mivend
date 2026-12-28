import { adminApi } from './client';
import {
    CounterpartyOverdueBreakdownDocument,
    CounterpartyOverdueDocumentsDocument,
    type CounterpartyOverdueBreakdownQuery,
    type CounterpartyOverdueDocumentsQuery,
} from './generated/graphql';

export type OverdueBreakdown = NonNullable<
    CounterpartyOverdueBreakdownQuery['counterpartyOverdueBreakdown']
>;
export type OverdueContractLine = OverdueBreakdown['contracts'][number];
export type OverdueDocumentLine =
    CounterpartyOverdueDocumentsQuery['counterpartyOverdueDocuments'][number];

// Null without the credit right or outside the caller's scope.
export async function fetchOverdueBreakdown(
    counterpartyId: string,
): Promise<OverdueBreakdown | null> {
    return (await adminApi(CounterpartyOverdueBreakdownDocument, { counterpartyId }))
        .counterpartyOverdueBreakdown;
}

export async function fetchOverdueDocuments(
    counterpartyId: string,
    contractId: string,
): Promise<OverdueDocumentLine[]> {
    return (await adminApi(CounterpartyOverdueDocumentsDocument, { counterpartyId, contractId }))
        .counterpartyOverdueDocuments;
}
