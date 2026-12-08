import type { CreditTermRow } from '../../api/creditTermList';

export type CreditTermTableRow = {
    id: string;
    number: string;
    createdAt: string;
    customer: string;
    counterpartyErpId: string;
    extraDays: number;
    status: string;
    decidedAt: string;
    justification: string;
    statusReason: string;
};

export function toCreditTermRows(items: CreditTermRow[]): CreditTermTableRow[] {
    return items.map(item => ({
        id: item.id,
        number: item.number,
        createdAt: item.createdAt as string,
        customer: item.counterpartyName ?? item.counterpartyErpId,
        counterpartyErpId: item.counterpartyErpId,
        extraDays: item.requestedExtraDays,
        status: item.status,
        decidedAt: (item.decidedAt as string | null) ?? '',
        justification: item.justification,
        statusReason: item.statusReason ?? '',
    }));
}
