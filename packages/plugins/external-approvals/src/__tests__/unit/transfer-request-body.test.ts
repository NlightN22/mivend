import { describe, expect, it } from 'vitest';

import {
    TRANSFER_APPROVAL_TYPE,
    buildTransferRequestBody,
    type TransferFacts,
} from '../../transfer/transfer-request-body';

const facts: TransferFacts = {
    transferId: 4,
    transferUuid: '6f1c2b9e-1d2a-4c3b-9e8f-0a1b2c3d4e5f',
    version: 1,
    number: '0010000012',
    fromTerritory: { uuid: '11111111-2222-4333-8444-555555555555', name: 'Territory A' },
    toTerritory: { uuid: '22222222-2222-4333-8444-555555555555', name: 'Territory B' },
    counterparties: [
        { erpId: 'cp-1', name: 'Customer 1' },
        { erpId: 'cp-2', name: 'x'.repeat(300) },
    ],
    reason: 'Rebalance',
    effectiveDate: '2026-12-10',
    initiatorErpId: 'head-1',
    receivingHeadErpId: 'head-2',
    territoryId: 7,
};

describe('buildTransferRequestBody', () => {
    it('carries the agreed fields and no currency', () => {
        const body = buildTransferRequestBody(facts, { sourceId: 'mivend' });
        expect(body).toMatchObject({
            source: 'mivend',
            approvalType: TRANSFER_APPROVAL_TYPE,
            documentId: facts.transferUuid,
            documentVersion: 1,
            initiator: { system: 'erp', id: 'head-1' },
            participants: { receivingHead: { system: 'erp', id: 'head-2' } },
            territoryTransfer: {
                number: '0010000012',
                fromTerritory: { id: facts.fromTerritory.uuid, name: 'Territory A' },
                toTerritory: { id: facts.toTerritory.uuid, name: 'Territory B' },
                reason: 'Rebalance',
                effectiveDate: '2026-12-10',
            },
        });
        expect(body).not.toHaveProperty('currency');
        expect(body.territoryTransfer.counterpartiesCount).toBe(facts.counterparties.length);
        expect(body.territoryTransfer.counterparties[0]).toEqual({
            id: 'cp-1',
            name: 'Customer 1',
        });
    });

    it('clips a long name to the contract limit', () => {
        const body = buildTransferRequestBody(facts, { sourceId: 'mivend' });
        expect(body.territoryTransfer.counterparties[1].name).toHaveLength(200);
    });

    it('sends the document link only over https', () => {
        const https = buildTransferRequestBody(facts, {
            sourceId: 'mivend',
            managerPublicUrl: 'https://manager.example.com',
        });
        expect(https.documentUrl).toBe('https://manager.example.com/territories/7');
        const http = buildTransferRequestBody(facts, {
            sourceId: 'mivend',
            managerPublicUrl: 'http://manager.example.com',
        });
        expect(http.documentUrl).toBeUndefined();
    });
});
