import { httpsLink, linksField, partnerUrlFor, type RequestLink } from '../request-links';
import type { UserRef } from '../types';

export const REBATE_OVERLAP_APPROVAL_TYPE = 'rebate.overlap';

export interface OverlapFactsItem {
    kind: 'agreement' | 'program';
    uuid: string;
    number: string;
    currency: string;
    periodFrom: string;
    periodTo: string;
    maxAmount: number | null;
}

export interface RebateOverlapFacts {
    overlapUuid: string;
    number: string;
    partnerUuid: string;
    partnerId: number;
    partnerName: string;
    mode: string;
    capPercent: number | null;
    priority: string[];
    items: OverlapFactsItem[];
    currency: string;
    totalPayout: number | null;
    initiatorErpId: string;
}

interface DocumentRef {
    kind: 'agreement' | 'program-participation';
    documentUuid: string;
    documentNumber: string;
}

export interface RebateOverlapBody {
    source: string;
    approvalType: typeof REBATE_OVERLAP_APPROVAL_TYPE;
    documentId: string;
    documentNumber: string;
    documentVersion: number;
    initiator: UserRef;
    currency: string;
    documentUrl?: string;
    links?: RequestLink[];
    rebateOverlap: {
        overlapUuid: string;
        overlapNumber: string;
        partner: { id: string; name: string };
        policy: string;
        capPercent?: number;
        priority?: DocumentRef[];
        documents: Array<DocumentRef & { maxAmount: number | null; currency: string }>;
        totalPayout: number | null;
        period: { from: string; to: string };
    };
}

const refOf = (item: OverlapFactsItem): DocumentRef => ({
    kind: item.kind === 'program' ? 'program-participation' : 'agreement',
    documentUuid: item.uuid,
    documentNumber: item.number.slice(0, 64),
});

const byNumber = (a: OverlapFactsItem, b: OverlapFactsItem): number =>
    a.number.localeCompare(b.number, 'en', { numeric: true });

// The listed documents first, the rest by number: the order the calculation applies, spelled out in full.
function precedence(items: OverlapFactsItem[], priority: string[]): DocumentRef[] {
    const listed = [...new Set(priority)].flatMap(key =>
        items.filter(i => `${i.kind}:${i.uuid}` === key),
    );
    const rest = items.filter(i => !listed.includes(i)).sort(byNumber);
    return [...listed, ...rest].map(refOf);
}

// The request has one version: a changed overlap is a new overlap with its own uuid. Money is already in minor units.
export function buildRebateOverlapBody(
    facts: RebateOverlapFacts,
    options: { sourceId: string; managerPublicUrl?: string },
): RebateOverlapBody {
    const documentUrl = httpsLink(
        options.managerPublicUrl,
        `/partners/${facts.partnerId}?tab=finance`,
    );
    const sameCurrency = facts.items.every(i => i.currency === facts.currency);
    return {
        source: options.sourceId,
        approvalType: REBATE_OVERLAP_APPROVAL_TYPE,
        documentId: facts.overlapUuid,
        documentNumber: facts.number.slice(0, 100),
        documentVersion: 1,
        initiator: { system: 'erp', id: facts.initiatorErpId },
        currency: facts.currency,
        ...(documentUrl && { documentUrl }),
        ...linksField([['partner', partnerUrlFor(options.managerPublicUrl, facts.partnerId)]]),
        rebateOverlap: {
            overlapUuid: facts.overlapUuid,
            overlapNumber: facts.number.replace(/\D/g, '').slice(0, 32),
            partner: {
                id: facts.partnerUuid,
                name: facts.partnerName.slice(0, 200) || 'Партнёр без названия',
            },
            policy: facts.mode,
            ...(facts.mode === 'cap' &&
                facts.capPercent !== null && { capPercent: facts.capPercent }),
            ...(facts.mode === 'priority' && { priority: precedence(facts.items, facts.priority) }),
            documents: facts.items.map(item => ({
                ...refOf(item),
                maxAmount: item.maxAmount === null ? null : Math.round(item.maxAmount),
                currency: item.currency,
            })),
            totalPayout: sameCurrency ? facts.totalPayout : null,
            period: {
                from: facts.items.map(i => i.periodFrom).sort()[0],
                to: facts.items
                    .map(i => i.periodTo)
                    .sort()
                    .reverse()[0],
            },
        },
    };
}
