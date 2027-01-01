import { contractUrlFor } from '../request-links';
import {
    COMMITMENT_NON_FULFILMENT_TYPE,
    nonFulfilmentState,
} from '../commitment-non-fulfilment/non-fulfilment-body';
import type { NonFulfilmentBody } from '../commitment-non-fulfilment/non-fulfilment-body';

export interface EquipmentShortfallFacts {
    contractUuid: string;
    contractNumber: string;
    contractId: number;
    currency: string | null;
    brandName: string;
    valueMinor: string;
    writeOffPercent: string;
    writtenOffMinor: string;
    periodStart: string | null;
    periodEnd: string;
    partnerName: string;
    managerErpId: string | null;
    initiatorErpId: string;
}

const CONSEQUENCE_NOTE =
    'The equipment was not fully written off by the end of the contract term. The approval decides the consequence; nothing is changed automatically.';

const clip = (text: string, max: number): string => text.trim().slice(0, max);
const money = (minor: string): string => (Number(minor) / 100).toFixed(2);

// Same request type and shape as a commitment notice: the contract is the document, the result row is value against written off.
// Null when a field the service requires cannot be filled truthfully: the caller logs it and files nothing.
export function buildEquipmentShortfallBody(
    facts: EquipmentShortfallFacts,
    options: { sourceId: string; managerPublicUrl?: string },
): NonFulfilmentBody | null {
    const url = contractUrlFor(options.managerPublicUrl, facts.contractId);
    const number = facts.contractNumber.trim();
    const partnerName = clip(facts.partnerName, 200);
    if (!url || !/^\d{1,18}$/.test(number) || !partnerName || !facts.initiatorErpId) return null;
    const code = facts.currency?.trim() || 'currency units';
    const planned = Math.max(0, Number(facts.valueMinor));
    const actual = Math.max(0, Number(facts.writtenOffMinor));
    const ratio = planned > 0 ? Math.round((actual / planned) * 10_000) / 10_000 : 0;
    const from = facts.periodStart ? ` from ${facts.periodStart}` : '';
    return {
        source: options.sourceId,
        approvalType: COMMITMENT_NON_FULFILMENT_TYPE,
        documentId: facts.contractUuid,
        documentVersion: 1,
        documentNumber: number,
        initiator: { system: 'erp', id: facts.initiatorErpId },
        ...(facts.managerErpId
            ? { participants: { manager: { system: 'erp' as const, id: facts.managerErpId } } }
            : {}),
        documentUrl: url,
        commitmentNonFulfilment: {
            partnerName,
            commitments: [
                {
                    commitmentNumber: number,
                    goalText: `Write off equipment worth ${money(facts.valueMinor)} ${code} by ${facts.writeOffPercent}% of the turnover of brand ${clip(facts.brandName, 200)}${from} to ${facts.periodEnd}`,
                },
            ],
            results: [
                {
                    metric: `Equipment written off, ${code}`,
                    planned,
                    actual,
                    ratio,
                    state: nonFulfilmentState(planned, actual),
                    url,
                },
            ],
            consequenceNote: CONSEQUENCE_NOTE,
        },
    };
}
