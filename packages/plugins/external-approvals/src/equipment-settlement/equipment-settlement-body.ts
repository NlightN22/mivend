import type { SettlementActDetails } from '@mivend/plugin-documents';

import { contractUrlFor, customerUrlFor, partnerUrlFor } from '../request-links';
import type { UserRef } from '../types';

export const EQUIPMENT_SETTLEMENT_TYPE = 'equipment.settlement';

export interface EquipmentSettlementFacts {
    actUuid: string;
    actNumber: string;
    outcome: string;
    returnedEquipment: string | null;
    details: SettlementActDetails;
    contractId: number;
    contractRef: string;
    contractName: string;
    counterpartyId: number;
    counterpartyRef: string;
    counterpartyName: string;
    partnerId: number;
    partnerUuid: string;
    partnerNumber: string;
    partnerName: string;
    managerErpId: string | null;
    initiatorErpId: string;
}

interface Ref {
    id: string;
    name: string;
    url?: string;
}

export interface EquipmentSettlementBody {
    source: string;
    approvalType: typeof EQUIPMENT_SETTLEMENT_TYPE;
    documentId: string;
    documentVersion: number;
    documentNumber: string;
    initiator: UserRef;
    participants?: { manager: UserRef };
    currency: string;
    documentUrl: string;
    equipmentSettlement: {
        partner: { id: string; number: string; name: string; url?: string };
        counterparty: Ref;
        contract: Ref;
        amountMinor: number;
        equipment: {
            valueMinor: number;
            writtenOffMinor: number;
            remainingMinor: number;
            termEnd: string;
        };
        annexNumber: string;
        outcome: 'write_off' | 'carry_over' | 'return';
        nextAnnexNumber?: string;
        returnedEquipment?: string;
        carryOverCount?: number;
        reason: string;
    };
}

const MAX_MINOR = 1_000_000_000_000_000n;
const DIGITS = /^\d{1,18}$/;
const clip = (text: string, max: number): string => text.trim().slice(0, max);

function minor(value: string): number | null {
    if (!/^\d+$/.test(value) || BigInt(value) > MAX_MINOR) return null;
    return Number(value);
}

// Null when a field the service requires cannot be filled truthfully: the caller logs it and files nothing.
export function buildEquipmentSettlementBody(
    facts: EquipmentSettlementFacts,
    options: { sourceId: string; managerPublicUrl?: string },
): EquipmentSettlementBody | null {
    const { details, outcome } = facts;
    const base = options.managerPublicUrl;
    const url = contractUrlFor(base, facts.contractId);
    const amount = minor(details.amountMinor);
    const value = minor(details.equipment.valueMinor);
    const writtenOff = minor(details.equipment.writtenOffMinor);
    const remaining = minor(details.equipment.remainingMinor);
    const carry = outcome === 'carry_over';
    if (
        !url ||
        amount === null ||
        amount < 1 ||
        value === null ||
        amount > value ||
        writtenOff === null ||
        remaining === null ||
        !/^[A-Z]{3}$/.test(details.currency) ||
        !DIGITS.test(facts.actNumber) ||
        !DIGITS.test(details.annexNumber) ||
        !facts.partnerName.trim() ||
        !facts.initiatorErpId ||
        !['write_off', 'carry_over', 'return'].includes(outcome)
    ) {
        return null;
    }
    const nextAnnexNumber = details.carryOver?.number;
    const returned = clip(facts.returnedEquipment ?? '', 2000);
    if (
        (carry && (details.carryOverCount === null || !nextAnnexNumber)) ||
        (outcome === 'return' && returned === '')
    ) {
        return null;
    }
    const counterpartyUrl = customerUrlFor(base, facts.counterpartyId);
    const partnerUrl = partnerUrlFor(base, facts.partnerId);
    return {
        source: options.sourceId,
        approvalType: EQUIPMENT_SETTLEMENT_TYPE,
        documentId: facts.actUuid,
        documentVersion: 1,
        documentNumber: facts.actNumber,
        initiator: { system: 'erp', id: facts.initiatorErpId },
        ...(facts.managerErpId
            ? { participants: { manager: { system: 'erp' as const, id: facts.managerErpId } } }
            : {}),
        currency: details.currency,
        documentUrl: url,
        equipmentSettlement: {
            partner: {
                id: facts.partnerUuid,
                number: clip(facts.partnerNumber, 64),
                name: clip(facts.partnerName, 200),
                ...(partnerUrl && { url: partnerUrl }),
            },
            counterparty: {
                id: clip(facts.counterpartyRef, 128),
                name: clip(facts.counterpartyName, 200),
                ...(counterpartyUrl && { url: counterpartyUrl }),
            },
            contract: {
                id: clip(facts.contractRef, 128),
                name: clip(facts.contractName, 200),
                url,
            },
            amountMinor: amount,
            equipment: {
                valueMinor: value,
                writtenOffMinor: writtenOff,
                remainingMinor: remaining,
                termEnd: details.equipment.termEnd,
            },
            annexNumber: details.annexNumber,
            outcome: outcome as 'write_off' | 'carry_over' | 'return',
            ...(carry && { nextAnnexNumber, carryOverCount: details.carryOverCount as number }),
            ...(outcome === 'return' && { returnedEquipment: returned }),
            reason: `Unrepaid part of equipment annex ${details.annexNumber} after the term end ${details.equipment.termEnd}; proposed outcome: ${outcome.replace('_', '-')}.`,
        },
    };
}
