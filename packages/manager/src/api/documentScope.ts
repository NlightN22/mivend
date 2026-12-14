import { adminApi } from './client';
import { DiscountGrantDraftUuidDocument } from './generated/graphql';

export async function fetchDraftScopeUuid(entryId: string): Promise<string> {
    return (await adminApi(DiscountGrantDraftUuidDocument, { id: entryId })).discountGrantDraftUuid;
}
