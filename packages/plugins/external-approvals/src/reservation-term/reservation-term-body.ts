import { documentUrlFor } from '../credit-request-body';
import { customerUrlFor } from '../request-links';
import type { UserRef } from '../types';

export const RESERVATION_APPROVAL_TYPE = 'reservation.extension';

export interface ReservationTermFacts {
    requestUuid: string;
    version: number;
    number: string;
    orderCode: string;
    counterpartyId: number;
    counterpartyErpId: string;
    counterpartyName: string;
    // YYYY-MM-DD of the current end; absent for a first reservation.
    currentExpiry: string | null;
    requestedDays: number;
    totalDays: number;
    prepaid: boolean;
    justification: string | null;
    initiatorErpId: string;
    // The ERP manager of the counterparty; the approvals service routes the sales manager by it.
    managerErpId?: string | null;
}

export interface ReservationTermBody {
    source: string;
    approvalType: typeof RESERVATION_APPROVAL_TYPE;
    documentId: string;
    documentVersion: number;
    documentNumber: string;
    initiator: UserRef;
    participants?: { manager: UserRef };
    counterparty: { id: string; name: string; url?: string };
    documentUrl?: string;
    reservationExtension: {
        customer: { id: string; name: string };
        currentExpiry?: string;
        requestedDays: number;
        totalDays: number;
        prepaid: boolean;
        justification?: string;
    };
}

// No threshold, ceiling or approver is decided here: the facts go to the approvals service.
export function buildReservationTermBody(
    facts: ReservationTermFacts,
    options: { sourceId: string; managerPublicUrl?: string },
): ReservationTermBody {
    const documentUrl = documentUrlFor(options.managerPublicUrl, facts.orderCode);
    const url = customerUrlFor(options.managerPublicUrl, facts.counterpartyId);
    const justification = facts.justification?.trim().slice(0, 4000);
    const customer = {
        id: facts.counterpartyErpId.slice(0, 128),
        name: facts.counterpartyName.slice(0, 200) || facts.counterpartyErpId.slice(0, 200),
    };
    return {
        source: options.sourceId,
        approvalType: RESERVATION_APPROVAL_TYPE,
        documentId: facts.requestUuid,
        documentVersion: facts.version,
        documentNumber: facts.number.slice(0, 100),
        initiator: { system: 'erp', id: facts.initiatorErpId },
        ...(facts.managerErpId && {
            participants: { manager: { system: 'erp', id: facts.managerErpId } },
        }),
        counterparty: { ...customer, ...(url && { url }) },
        ...(documentUrl && { documentUrl }),
        reservationExtension: {
            customer,
            ...(facts.currentExpiry && { currentExpiry: facts.currentExpiry }),
            requestedDays: facts.requestedDays,
            totalDays: facts.totalDays,
            prepaid: facts.prepaid,
            ...(justification && { justification }),
        },
    };
}
