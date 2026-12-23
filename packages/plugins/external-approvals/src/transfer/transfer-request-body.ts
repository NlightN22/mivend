import { customerUrlFor, documentNumberOf, httpsLink } from '../request-links';
import type { UserRef } from '../types';

export const TRANSFER_APPROVAL_TYPE = 'territory.transfer';
export const PRODUCT_TRANSFER_APPROVAL_TYPE = 'territory.product-transfer';

export interface TransferFacts {
    transferId: number;
    transferUuid: string;
    version: number;
    number: string;
    fromTerritory: { uuid: string; name: string };
    toTerritory: { uuid: string; name: string };
    counterparties: Array<{ erpId: string; name: string; counterpartyId?: number }>;
    // Set for a product range transfer; the counterparty list is empty then.
    products?: {
        count: number;
        items: Array<{ erpId: string | null; name: string }>;
        affectedCustomers: number;
    } | null;
    reason: string;
    effectiveDate: string;
    initiatorErpId: string;
    receivingHeadErpId: string;
    territoryId: number;
}

interface TerritoryRef {
    id: string;
    name: string;
}

interface RequestEnvelope {
    source: string;
    documentId: string;
    documentVersion: number;
    initiator: UserRef;
    documentNumber?: string;
    documentUrl?: string;
    participants: { receivingHead: UserRef };
}

export interface TransferRequestBody extends RequestEnvelope {
    approvalType: typeof TRANSFER_APPROVAL_TYPE;
    territoryTransfer: {
        number: string;
        fromTerritory: { id: string; name: string };
        toTerritory: { id: string; name: string };
        counterpartiesCount: number;
        counterparties: Array<{ id: string; name: string; url?: string }>;
        reason: string;
        effectiveDate: string;
    };
}

export interface ProductTransferRequestBody extends RequestEnvelope {
    approvalType: typeof PRODUCT_TRANSFER_APPROVAL_TYPE;
    territoryProductTransfer: {
        number: string;
        fromTerritory: TerritoryRef;
        toTerritory: TerritoryRef;
        productsCount: number;
        products: Array<{ id: string; name: string }>;
        affectedCustomersCount: number;
        reason: string;
        effectiveDate: string;
    };
}

const clip = (name: string, fallback: string): string =>
    name.trim().slice(0, 200) || fallback.slice(0, 200);

const territoryRef = (t: { uuid: string; name: string }): TerritoryRef => ({
    id: t.uuid,
    name: clip(t.name, t.uuid),
});

type Options = { sourceId: string; managerPublicUrl?: string };

function envelope(facts: TransferFacts, options: Options): RequestEnvelope {
    const documentUrl = httpsLink(options.managerPublicUrl, `/territories/${facts.territoryId}`);
    const documentNumber = documentNumberOf(facts.number);
    return {
        source: options.sourceId,
        documentId: facts.transferUuid,
        documentVersion: facts.version,
        initiator: { system: 'erp', id: facts.initiatorErpId },
        ...(documentNumber && { documentNumber }),
        ...(documentUrl && { documentUrl }),
        participants: { receivingHead: { system: 'erp', id: facts.receivingHeadErpId } },
    };
}

// Currency is not part of these kinds; the listed rows are the snapshot the approver sees.
export function buildTransferRequestBody(
    facts: TransferFacts,
    options: Options,
): TransferRequestBody {
    return {
        ...envelope(facts, options),
        approvalType: TRANSFER_APPROVAL_TYPE,
        territoryTransfer: {
            number: facts.number.slice(0, 64),
            fromTerritory: territoryRef(facts.fromTerritory),
            toTerritory: territoryRef(facts.toTerritory),
            counterpartiesCount: facts.counterparties.length,
            counterparties: facts.counterparties.map(c => {
                const url =
                    c.counterpartyId === undefined
                        ? undefined
                        : customerUrlFor(options.managerPublicUrl, c.counterpartyId);
                return { id: c.erpId, name: clip(c.name, c.erpId), ...(url && { url }) };
            }),
            reason: facts.reason.trim().slice(0, 4000),
            effectiveDate: facts.effectiveDate,
        },
    };
}

export function buildProductTransferRequestBody(
    facts: TransferFacts & { products: NonNullable<TransferFacts['products']> },
    options: Options,
): ProductTransferRequestBody {
    return {
        ...envelope(facts, options),
        approvalType: PRODUCT_TRANSFER_APPROVAL_TYPE,
        territoryProductTransfer: {
            number: facts.number.slice(0, 64),
            fromTerritory: territoryRef(facts.fromTerritory),
            toTerritory: territoryRef(facts.toTerritory),
            productsCount: facts.products.count,
            // Only products the ERP knows are named; the list may be shorter than the count.
            products: facts.products.items.flatMap(p =>
                p.erpId ? [{ id: p.erpId, name: clip(p.name, p.erpId) }] : [],
            ),
            affectedCustomersCount: facts.products.affectedCustomers,
            reason: facts.reason.trim().slice(0, 2000),
            effectiveDate: facts.effectiveDate,
        },
    };
}
