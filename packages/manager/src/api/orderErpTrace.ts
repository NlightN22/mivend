import { adminApi } from './client';
import { DismissErpRestoredNoteDocument } from './generated/graphql';

export async function dismissErpRestoredNote(orderId: string): Promise<boolean> {
    const data = await adminApi(DismissErpRestoredNoteDocument, { orderId });
    return data.dismissErpRestoredNote;
}
