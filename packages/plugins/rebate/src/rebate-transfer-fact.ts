export type TransferStatus = 'not_sent' | 'accepted' | 'rejected' | 'posted';

export type TransferFact =
    | { type: 'accepted'; version: number }
    | { type: 'rejected'; version: number; reason: string }
    | { type: 'posted'; version: number; documentId: string; documentNumber: string };

export type TransferDecision =
    | { apply: true; status: TransferStatus; erpId: string | null; note: string | null }
    | { apply: false; why: 'stale-version' | 'already-posted' | 'not-newer' };

const RANK: Record<TransferStatus, number> = { not_sent: 0, accepted: 1, rejected: 2, posted: 3 };

// A fact never lowers the status (a posted settlement stays posted), a fact about a lower version is stale, and a refusal of the
// current version may be followed by acceptance only through a new version, never by a late duplicate of an older fact.
export function decideTransfer(
    current: { status: TransferStatus; version: number },
    fact: TransferFact,
): TransferDecision {
    if (fact.version < current.version) return { apply: false, why: 'stale-version' };
    if (current.status === 'posted') return { apply: false, why: 'already-posted' };
    const next: TransferStatus = fact.type;
    if (RANK[next] <= RANK[current.status]) return { apply: false, why: 'not-newer' };
    if (fact.type === 'posted') {
        return { apply: true, status: 'posted', erpId: fact.documentId, note: fact.documentNumber };
    }
    if (fact.type === 'rejected')
        return { apply: true, status: 'rejected', erpId: null, note: fact.reason };
    return { apply: true, status: 'accepted', erpId: null, note: null };
}
