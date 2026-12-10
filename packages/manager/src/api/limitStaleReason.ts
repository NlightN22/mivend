import type { LimitChangeRequestView } from './contractLimitChange';

type Fact = NonNullable<LimitChangeRequestView['statusReasonFacts']>[number];

export interface StaleReasonPart {
    key: string;
    name: string | null;
    number: string | null;
    excess: number | null;
    money: boolean;
}

const KNOWN = ['CONTRACT_MISSING', 'BASELINE_CHANGED', 'CAP_EXCEEDED'];

function keyFor(code: string, fact: Fact): string {
    if (code === 'CONTRACT_MISSING') return 'contracts.limit.stale.CONTRACT_MISSING';
    if (code === 'BASELINE_CHANGED') return `contracts.limit.stale.BASELINE_CHANGED.${fact.figure}`;
    if (fact.exceededBy === null) return 'contracts.limit.stale.CAP_EXCEEDED.hidden';
    return `contracts.limit.stale.CAP_EXCEEDED.${fact.capLevel}.${fact.figure}`;
}

// Null for a code this client does not know: the stored English text is shown instead.
export function staleReasonParts(
    request: Pick<LimitChangeRequestView, 'statusReasonCode' | 'statusReasonFacts'>,
): StaleReasonPart[] | null {
    const code = request.statusReasonCode;
    if (!code || !KNOWN.includes(code) || !request.statusReasonFacts?.length) return null;
    return request.statusReasonFacts.map(f => ({
        key: keyFor(code, f),
        name: f.contractName,
        number: f.contractNumber,
        excess: f.exceededBy,
        money: f.figure === 'amount',
    }));
}
