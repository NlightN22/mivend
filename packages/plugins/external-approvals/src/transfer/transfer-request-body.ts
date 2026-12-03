import { documentNumberOf, httpsLink } from '../request-links';
import type { UserRef } from '../types';

export const TRANSFER_APPROVAL_TYPE = 'territory.transfer';

export interface TransferFacts {
    transferId: number;
    transferUuid: string;
    version: number;
    number: string;
    fromTerritory: { uuid: string; name: string };
    toTerritory: { uuid: string; name: string };
    counterparties: Array<{ erpId: string; name: string }>;
    reason: string;
    effectiveDate: string;
    initiatorErpId: string;
    receivingHeadErpId: string;
    territoryId: number;
}

export interface TransferRequestBody {
    source: string;
    approvalType: typeof TRANSFER_APPROVAL_TYPE;
    documentId: string;
    documentVersion: number;
    initiator: UserRef;
    documentNumber?: string;
    documentUrl?: string;
    participants: { receivingHead: UserRef };
    territoryTransfer: {
        number: string;
        fromTerritory: { id: string; name: string };
        toTerritory: { id: string; name: string };
        counterpartiesCount: number;
        counterparties: Array<{ id: string; name: string }>;
        reason: string;
        effectiveDate: string;
    };
}

const clip = (name: string, fallback: string): string =>
    name.trim().slice(0, 200) || fallback.slice(0, 200);

// Currency is not part of this kind; the counterparty list is the snapshot the approver sees.
export function buildTransferRequestBody(
    facts: TransferFacts,
    options: { sourceId: string; managerPublicUrl?: string },
): TransferRequestBody {
    const documentUrl = httpsLink(options.managerPublicUrl, `/territories/${facts.territoryId}`);
    const documentNumber = documentNumberOf(facts.number);
    return {
        source: options.sourceId,
        approvalType: TRANSFER_APPROVAL_TYPE,
        documentId: facts.transferUuid,
        documentVersion: facts.version,
        initiator: { system: 'erp', id: facts.initiatorErpId },
        ...(documentNumber && { documentNumber }),
        ...(documentUrl && { documentUrl }),
        participants: { receivingHead: { system: 'erp', id: facts.receivingHeadErpId } },
        territoryTransfer: {
            number: facts.number.slice(0, 64),
            fromTerritory: {
                id: facts.fromTerritory.uuid,
                name: clip(facts.fromTerritory.name, facts.fromTerritory.uuid),
            },
            toTerritory: {
                id: facts.toTerritory.uuid,
                name: clip(facts.toTerritory.name, facts.toTerritory.uuid),
            },
            counterpartiesCount: facts.counterparties.length,
            counterparties: facts.counterparties.map(c => ({
                id: c.erpId,
                name: clip(c.name, c.erpId),
            })),
            reason: facts.reason.trim().slice(0, 4000),
            effectiveDate: facts.effectiveDate,
        },
    };
}
