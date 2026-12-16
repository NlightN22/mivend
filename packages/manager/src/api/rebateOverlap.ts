import { adminApi } from './client';
import {
    RebateOverlapPreviewDocument,
    RebateOverlapsOfPartnerDocument,
    RequestRebateOverlapApprovalDocument,
    type RebateOverlapPreviewQuery,
    type RebateOverlapsOfPartnerQuery,
} from './generated/graphql';

export type RebateOverlapPreview = NonNullable<RebateOverlapPreviewQuery['rebateOverlapPreview']>;
export type RebateOverlapRow = RebateOverlapsOfPartnerQuery['rebateOverlapsOfPartner'][number];

export const OVERLAP_MODES = ['largest-benefit', 'stacking', 'priority', 'cap'] as const;
export type OverlapMode = (typeof OVERLAP_MODES)[number];

export interface OverlapTarget {
    partnerUuid: string;
    kind: 'agreement' | 'program';
    uuid: string;
}

export async function loadOverlapPreview(target: OverlapTarget): Promise<RebateOverlapPreview> {
    const found = (await adminApi(RebateOverlapPreviewDocument, target)).rebateOverlapPreview;
    if (!found) throw new Error('rebate.OVERLAP_NOT_FOUND');
    return found;
}

export async function loadPartnerOverlaps(partnerUuid: string): Promise<RebateOverlapRow[]> {
    return (await adminApi(RebateOverlapsOfPartnerDocument, { partnerUuid }))
        .rebateOverlapsOfPartner;
}

export async function requestOverlapApproval(
    target: OverlapTarget,
    mode: OverlapMode,
    capPercent: number | null,
    priority: string[],
): Promise<void> {
    await adminApi(RequestRebateOverlapApprovalDocument, {
        input: { ...target, mode, capPercent, priority },
    });
}

// The error text key of a refusal of the overlap approval, or null for a failure that is not one.
export function overlapErrorCode(error: unknown): string | null {
    const text = error instanceof Error ? error.message : '';
    return /rebate\.OVERLAP_([A-Z_]+)/.exec(text)?.[1] ?? null;
}
