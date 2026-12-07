import type { SliceSet } from '../api/salesSlices';

export type SliceSetBadge = 'approved' | 'pending' | 'rejected' | 'stale' | 'returned' | 'draft';

// A draft with an open request waits for the decision; a draft whose last request ended without approval shows how.
export function sliceSetBadge(set: Pick<SliceSet, 'status' | 'approval'>): SliceSetBadge {
    if (set.status === 'approved') return 'approved';
    if (set.approval?.status === 'pending') return 'pending';
    if (set.approval?.status === 'rejected') return 'rejected';
    if (set.approval?.status === 'stale') return 'stale';
    if (set.approval?.status === 'returned') return 'returned';
    return 'draft';
}

export const BADGE_VARIANT: Record<SliceSetBadge, 'success' | 'warning' | 'danger' | 'neutral'> = {
    approved: 'success',
    pending: 'warning',
    rejected: 'danger',
    stale: 'warning',
    returned: 'warning',
    draft: 'neutral',
};
