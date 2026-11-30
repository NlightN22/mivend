import { Logger } from '@nestjs/common';

import { loggerCtx } from '../types';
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
    documentUrl?: string;
    participants: { receivingHead: UserRef };
    territoryTransfer: {
        number: string;
        fromTerritory: { id: string; name: string };
        toTerritory: { id: string; name: string };
        counterparties: Array<{ id: string; name: string }>;
        reason: string;
        effectiveDate: string;
    };
}

const clip = (name: string): string => name.slice(0, 200);

function documentUrlFor(base: string | undefined, territoryId: number): string | undefined {
    if (!base) return undefined;
    const url = URL.canParse(base) ? new URL(`/territories/${territoryId}`, base) : null;
    if (url?.protocol === 'https:') return url.toString();
    Logger.warn('MANAGER_PUBLIC_URL is not an https URL: documentUrl is omitted', loggerCtx);
    return undefined;
}

// Currency is not part of this kind; the counterparty list is the snapshot the approver sees.
export function buildTransferRequestBody(
    facts: TransferFacts,
    options: { sourceId: string; managerPublicUrl?: string },
): TransferRequestBody {
    const documentUrl = documentUrlFor(options.managerPublicUrl, facts.territoryId);
    return {
        source: options.sourceId,
        approvalType: TRANSFER_APPROVAL_TYPE,
        documentId: facts.transferUuid,
        documentVersion: facts.version,
        initiator: { system: 'erp', id: facts.initiatorErpId },
        ...(documentUrl && { documentUrl }),
        participants: { receivingHead: { system: 'erp', id: facts.receivingHeadErpId } },
        territoryTransfer: {
            number: facts.number.slice(0, 64),
            fromTerritory: { id: facts.fromTerritory.uuid, name: clip(facts.fromTerritory.name) },
            toTerritory: { id: facts.toTerritory.uuid, name: clip(facts.toTerritory.name) },
            counterparties: facts.counterparties.map(c => ({ id: c.erpId, name: clip(c.name) })),
            reason: facts.reason,
            effectiveDate: facts.effectiveDate,
        },
    };
}
