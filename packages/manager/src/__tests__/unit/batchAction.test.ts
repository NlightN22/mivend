import { describe, expect, it } from 'vitest';
import { batchActionKey } from '../../components/bulk-operations/batchAction';

describe('batchActionKey', () => {
    it('names the portal access action that was chosen', () => {
        expect(
            batchActionKey({
                operationType: 'counterparty-portal-access',
                parameters: { action: 'deactivate' },
            }),
        ).toBe('bulkOperations.activation.deactivateTitle');
        expect(
            batchActionKey({
                operationType: 'counterparty-portal-access',
                parameters: { action: 'activate' },
            }),
        ).toBe('bulkOperations.activation.activateTitle');
    });

    it('says nothing for operations without a choice or for missing parameters', () => {
        expect(
            batchActionKey({ operationType: 'counterparty-password-reset', parameters: {} }),
        ).toBe('');
        expect(
            batchActionKey({ operationType: 'counterparty-portal-access', parameters: null }),
        ).toBe('');
    });
});
