import type { TerritoryTaskSendStatus } from '../entities/external-territory-task-episode.entity';

export interface EpisodeState {
    episode: number;
    status: 'open' | 'closed';
    revision: number;
    ackedHash: string | null;
    sendStatus: TerritoryTaskSendStatus;
}

export type PlanDecision =
    | { kind: 'skip'; reason: 'nothing-to-report' | 'in-flight' | 'unchanged' }
    | { kind: 'new-episode'; episode: number; revision: 1 }
    | { kind: 'send'; revision: number; closes: boolean }
    | { kind: 'close-local' };

// Decides what one daily pass does for a department from its latest episode and the current list.
export function planDepartment(
    latest: EpisodeState | null,
    itemsCount: number,
    hash: string,
): PlanDecision {
    if (!latest || latest.status === 'closed') {
        if (itemsCount === 0) return { kind: 'skip', reason: 'nothing-to-report' };
        return { kind: 'new-episode', episode: (latest?.episode ?? 0) + 1, revision: 1 };
    }
    if (latest.sendStatus === 'queued' || latest.sendStatus === 'sent') {
        return { kind: 'skip', reason: 'in-flight' };
    }
    if (itemsCount === 0) {
        return latest.ackedHash === null
            ? { kind: 'close-local' }
            : { kind: 'send', revision: latest.revision + 1, closes: true };
    }
    if (latest.sendStatus === 'idle' && latest.ackedHash === hash) {
        return { kind: 'skip', reason: 'unchanged' };
    }
    return { kind: 'send', revision: latest.revision + 1, closes: false };
}
