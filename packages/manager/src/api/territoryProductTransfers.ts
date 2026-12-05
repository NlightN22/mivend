import { adminApi } from './client';
import {
    CreateTerritoryProductTransferRequestDocument,
    SubmitTerritoryTransferRequestDocument,
    TerritoryProductTransferPreviewDocument,
    type TerritoryProductTransferInput,
    type TerritoryProductTransferPreviewQuery,
} from './generated/graphql';
import { draftIssue, draftToInput, type RuleDraft } from './territoryProductRules';

export type ProductTransferPreview =
    TerritoryProductTransferPreviewQuery['territoryProductTransferPreview'];

// Null until a target is chosen and every condition set is complete.
export function productTransferInput(
    fromTerritoryId: string,
    toTerritoryId: string,
    drafts: RuleDraft[],
): TerritoryProductTransferInput | null {
    if (!toTerritoryId || drafts.length === 0 || drafts.some(d => draftIssue(d, ''))) return null;
    return { fromTerritoryId, toTerritoryId, selection: drafts.map(d => draftToInput(d).filter) };
}

export async function fetchProductTransferPreview(
    input: TerritoryProductTransferInput,
): Promise<ProductTransferPreview> {
    return (await adminApi(TerritoryProductTransferPreviewDocument, { input }))
        .territoryProductTransferPreview;
}

// Create then submit; a failed submit leaves a draft the author can cancel from the list.
export async function requestProductTransfer(
    input: TerritoryProductTransferInput,
    reason: string,
): Promise<void> {
    const { id } = (
        await adminApi(CreateTerritoryProductTransferRequestDocument, {
            input: { ...input, reason },
        })
    ).createTerritoryProductTransferRequest;
    await adminApi(SubmitTerritoryTransferRequestDocument, { id });
}
