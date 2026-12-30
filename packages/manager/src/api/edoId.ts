import { adminApi } from './client';
import {
    CounterpartyEdoIdDocument,
    SetCounterpartyEdoIdDocument,
    SetOrganizationEdoIdDocument,
} from './generated/graphql';

export async function fetchCounterpartyEdoId(id: string): Promise<string | null> {
    const result = await adminApi(CounterpartyEdoIdDocument, { id });
    return result.counterparty?.edoId ?? null;
}

export async function saveCounterpartyEdoId(id: string, edoId: string): Promise<string | null> {
    const result = await adminApi(SetCounterpartyEdoIdDocument, { counterpartyId: id, edoId });
    return result.setCounterpartyEdoId.edoId ?? null;
}

export async function saveOrganizationEdoId(erpId: string, edoId: string): Promise<string | null> {
    const result = await adminApi(SetOrganizationEdoIdDocument, { erpId, edoId });
    return result.setOrganizationEdoId.edoId ?? null;
}
