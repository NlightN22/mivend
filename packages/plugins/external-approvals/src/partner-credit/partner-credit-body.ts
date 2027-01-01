import { boundedDays, nonNegative } from '../credit-request-body';
import { type EquipmentField } from '../equipment/equipment-field';
import { justificationWithEquipment } from '../equipment/equipment-note';
import {
    contractUrlFor,
    customerUrlFor,
    httpsLink,
    linksField,
    partnerUrlFor,
    type RequestLink,
} from '../request-links';
import type { UserRef } from '../types';

export const PARTNER_CREDIT_CHANGE_APPROVAL_TYPE = 'partner.credit-change';

export const MAX_COUNTERPARTIES = 50;

export interface PartnerCreditCounterpartyFact {
    id: string;
    name: string;
    poolAmount: number;
    mainContractTermDays: number;
    // mivend ids, used only to link the manager portal pages.
    counterpartyId?: number;
    mainContractId?: number | null;
}

export interface PartnerCreditLineFact {
    kind: 'counterparty' | 'contract';
    externalId: string;
    counterpartyExternalId: string;
    number: string;
    name: string;
    currentAmount: string;
    requestedAmount: string;
    currentTermDays: number;
    requestedTermDays: number;
}

export interface PartnerCreditLine {
    id: string;
    number: string;
    name: string;
    creditLimit: { current: string; requested: string };
    termDays: { current: number; requested: number };
}

export interface PartnerCreditFacts {
    requestUuid: string;
    number: string;
    version: number;
    partnerUuid: string;
    partnerId?: number;
    partnerNumber: string;
    partnerName: string;
    currency: string;
    currentAmount: string | null;
    requestedAmount: string | null;
    currentTermDays: number | null;
    requestedTermDays: number | null;
    counterparties: PartnerCreditCounterpartyFact[];
    counterpartiesTotal: number;
    justification: string;
    equipmentNote?: string;
    equipment?: EquipmentField;
    initiatorErpId: string;
    lines?: PartnerCreditLineFact[];
}

export interface PartnerCreditBody {
    links?: RequestLink[];
    source: string;
    approvalType: typeof PARTNER_CREDIT_CHANGE_APPROVAL_TYPE;
    documentId: string;
    documentNumber: string;
    documentVersion: number;
    initiator: UserRef;
    currency: string;
    partnerCreditChange: {
        partner: { id: string; number: string; name: string; url?: string };
        creditLimit: { current: string; requested: string };
        termDays: { current: number; requested: number };
        counterparties: Array<{
            id: string;
            name: string;
            poolAmount: string;
            mainContractTermDays: number;
            url?: string;
            mainContractUrl?: string;
        }>;
        counterpartiesTotal: number;
        justification: string;
        equipment?: EquipmentField;
        counterpartyLines?: PartnerCreditLine[];
        contractLines?: Array<PartnerCreditLine & { counterpartyId: string }>;
    };
}

const amountOf = (value: string | null): string =>
    nonNegative(value === null ? 0 : Number(value)).toFixed(2);
const daysOf = (value: number | null): number => boundedDays(value ?? 0);

const lineOf = (l: PartnerCreditLineFact): PartnerCreditLine => ({
    id: l.externalId.slice(0, 128),
    number: l.number.slice(0, 64),
    name: l.name.slice(0, 200) || l.number.slice(0, 200),
    creditLimit: { current: amountOf(l.currentAmount), requested: amountOf(l.requestedAmount) },
    termDays: { current: daysOf(l.currentTermDays), requested: daysOf(l.requestedTermDays) },
});

// A first figure is sent with the current one as 0; routing and approvers are the service's, none is named here.
export function buildPartnerCreditBody(
    facts: PartnerCreditFacts,
    options: { sourceId: string; managerPublicUrl?: string },
): PartnerCreditBody {
    const base = options.managerPublicUrl;
    const partnerUrl =
        facts.partnerId === undefined ? undefined : partnerUrlFor(base, facts.partnerId);
    const listed = facts.counterparties.slice(0, MAX_COUNTERPARTIES);
    const counterpartyLines = (facts.lines ?? []).filter(l => l.kind === 'counterparty');
    const contractLines = (facts.lines ?? []).filter(l => l.kind === 'contract');
    return {
        source: options.sourceId,
        approvalType: PARTNER_CREDIT_CHANGE_APPROVAL_TYPE,
        documentId: facts.requestUuid,
        documentNumber: facts.number.slice(0, 100),
        documentVersion: facts.version,
        initiator: { system: 'erp', id: facts.initiatorErpId },
        currency: facts.currency,
        ...linksField([
            ['partner', partnerUrl],
            [
                'document',
                facts.partnerId === undefined
                    ? undefined
                    : httpsLink(base, `/partners/${facts.partnerId}?tab=finance`),
            ],
        ]),
        partnerCreditChange: {
            partner: {
                id: facts.partnerUuid,
                number: facts.partnerNumber.slice(0, 64),
                name: facts.partnerName.slice(0, 200) || facts.partnerNumber.slice(0, 200),
                ...(partnerUrl && { url: partnerUrl }),
            },
            creditLimit: {
                current: amountOf(facts.currentAmount),
                requested: amountOf(facts.requestedAmount),
            },
            termDays: {
                current: daysOf(facts.currentTermDays),
                requested: daysOf(facts.requestedTermDays),
            },
            counterparties: listed.map(c => {
                const url =
                    c.counterpartyId === undefined
                        ? undefined
                        : customerUrlFor(base, c.counterpartyId);
                const mainContractUrl = c.mainContractId
                    ? contractUrlFor(base, c.mainContractId)
                    : url;
                return {
                    id: c.id.slice(0, 128),
                    name: c.name.slice(0, 200) || c.id.slice(0, 200),
                    poolAmount: nonNegative(c.poolAmount).toFixed(2),
                    mainContractTermDays: boundedDays(c.mainContractTermDays),
                    ...(url && { url }),
                    ...(mainContractUrl && { mainContractUrl }),
                };
            }),
            counterpartiesTotal: Math.max(listed.length, Math.round(facts.counterpartiesTotal)),
            justification: justificationWithEquipment(
                facts.equipmentNote ?? '',
                facts.justification,
            ),
            ...(facts.equipment && { equipment: facts.equipment }),
            ...(counterpartyLines.length > 0 && {
                counterpartyLines: counterpartyLines.map(lineOf),
            }),
            ...(contractLines.length > 0 && {
                contractLines: contractLines.map(l => ({
                    ...lineOf(l),
                    counterpartyId: l.counterpartyExternalId.slice(0, 128),
                })),
            }),
        },
    };
}
