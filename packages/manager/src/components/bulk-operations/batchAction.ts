import type { BulkBatch } from '../../api/bulkOperations';

// The choice made on the parameters step, which the result must name because the title is the operation's.
export function batchActionKey(batch: Pick<BulkBatch, 'operationType' | 'parameters'>): string {
    if (batch.operationType !== 'counterparty-portal-access') return '';
    const action = (batch.parameters as Record<string, unknown> | null)?.action;
    if (action === 'activate') return 'bulkOperations.activation.activateTitle';
    if (action === 'deactivate') return 'bulkOperations.activation.deactivateTitle';
    return '';
}
