import { adminApi } from './client';
import { DiscountGrantScopeUuidDocument } from './generated/graphql';

export async function fetchTermsScopeUuid(entryId: string): Promise<string> {
    return (await adminApi(DiscountGrantScopeUuidDocument, { id: entryId })).discountGrantScopeUuid;
}
