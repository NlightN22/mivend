import { contractUrlFor } from '../request-links';
import type { UserRef } from '../types';

export const COMMITMENT_NON_FULFILMENT_TYPE = 'commitment.non-fulfilment';

export const nonFulfilmentLockKey = (commitmentUuid: string): string =>
    `commitment-non-fulfilment:${commitmentUuid}`;

export interface NonFulfilmentFacts {
    commitmentUuid: string;
    commitmentNumber: string;
    kind: string;
    scope: string;
    target: string;
    consumed: string;
    currency: string | null;
    contractId: number;
    partnerName: string;
    periodStart: string;
    periodEnd: string;
    managerErpId: string | null;
    initiatorErpId: string;
}

export type NonFulfilmentState = 'met' | 'partial' | 'missed';

export interface NonFulfilmentBody {
    source: string;
    approvalType: typeof COMMITMENT_NON_FULFILMENT_TYPE;
    documentId: string;
    documentVersion: number;
    documentNumber: string;
    initiator: UserRef;
    participants?: { manager: UserRef };
    documentUrl: string;
    commitmentNonFulfilment: {
        partnerName: string;
        commitments: Array<{ commitmentNumber: string; goalText: string }>;
        results: Array<{
            metric: string;
            planned: number;
            actual: number;
            ratio: number;
            state: NonFulfilmentState;
            url: string;
        }>;
        consequenceNote: string;
    };
}

const CONSEQUENCE_NOTE =
    'The commitment was not fulfilled by the end of its period. The approval decides the consequence for the related special terms; nothing is changed automatically.';

const clip = (text: string, max: number): string => text.trim().slice(0, max);
const minor = (value: string): number => Math.max(0, Math.round(Number(value) * 100));
const plain = (value: string): number => Math.max(0, Number(value));

function measure(
    kind: string,
    currency: string | null,
): { unit: string; metric: string; money: boolean } {
    if (kind === 'weight') return { unit: 'kg', metric: 'Weight bought, kg', money: false };
    if (kind === 'volume') return { unit: 'pcs', metric: 'Quantity bought, pcs', money: false };
    const code = currency?.trim() || 'currency units';
    return { unit: code, metric: `Purchase amount, ${code}`, money: true };
}

const scopeText = (scope: string): string =>
    scope === 'brand' ? ' of one brand' : scope === 'category' ? ' of one product category' : '';

export function nonFulfilmentState(planned: number, actual: number): NonFulfilmentState {
    if (actual >= planned) return 'met';
    return actual > 0 ? 'partial' : 'missed';
}

// Without the counterparty's manager the initiator is the partner owner and no participant is sent, so Work starts at the sales head.
// Null when a field the service requires cannot be filled truthfully: the caller logs it and files nothing.
export function buildNonFulfilmentBody(
    facts: NonFulfilmentFacts,
    version: number,
    options: { sourceId: string; managerPublicUrl?: string },
): NonFulfilmentBody | null {
    const url = contractUrlFor(options.managerPublicUrl, facts.contractId);
    const number = facts.commitmentNumber.trim();
    const partnerName = clip(facts.partnerName, 200);
    if (!url || !/^\d{1,18}$/.test(number) || !partnerName || !facts.initiatorErpId) return null;
    const { unit, metric, money } = measure(facts.kind, facts.currency);
    const planned = money ? minor(facts.target) : plain(facts.target);
    const actual = money ? minor(facts.consumed) : plain(facts.consumed);
    const ratio = planned > 0 ? Math.round((actual / planned) * 10_000) / 10_000 : 0;
    return {
        source: options.sourceId,
        approvalType: COMMITMENT_NON_FULFILMENT_TYPE,
        documentId: facts.commitmentUuid,
        documentVersion: version,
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
                    goalText: `Buy at least ${plain(facts.target)} ${unit}${scopeText(facts.scope)} from ${facts.periodStart} to ${facts.periodEnd}`,
                },
            ],
            results: [
                {
                    metric,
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
