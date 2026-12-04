import { createHash } from 'node:crypto';

import type { LineDraft } from './line-tree';

export const DROPPED_LINES_SHOWN = 200;

// A line whose parent chain is incomplete is never stored, so only lines with a stored chain survive a retake.
export function splitRetake(
    existing: readonly LineDraft[],
    next: readonly LineDraft[],
): { lines: LineDraft[]; dropped: LineDraft[] } {
    const byKey = new Map(next.map(line => [line.key, line]));
    const stored = (line: LineDraft): boolean => {
        if (line.parentKey === null) return true;
        const parent = byKey.get(line.parentKey);
        return parent !== undefined && stored(parent);
    };
    const lines = next.filter(stored);
    const kept = new Set(lines.map(line => line.key));
    return { lines, dropped: existing.filter(line => !kept.has(line.key)) };
}

export const carriesAmounts = (line: LineDraft): boolean =>
    line.amount !== 0 || line.targetAmount !== 0 || (line.proposalAmount ?? 0) !== 0;

// Names exactly what the caller was shown, so a confirmation never covers a loss that appeared later.
export function dropConfirmation(lines: readonly LineDraft[]): string {
    const rows = lines
        .map(l =>
            JSON.stringify([
                l.key,
                l.kind,
                l.subjectId,
                l.metric,
                l.targetAmount,
                l.proposalAmount,
                l.amount,
            ]),
        )
        .sort();
    return createHash('sha256').update(rows.join('\n')).digest('hex');
}
