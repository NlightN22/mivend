import type { Repository } from 'typeorm';

import { SalesPlanLine } from './entities/sales-plan-line.entity';
import type { LineDraft } from './line-tree';

type Writable = Omit<LineDraft, 'key' | 'parentKey'> & { key: string; parentKey: string | null };

// One INSERT per tree level instead of one per line; a parent level is stored before its children.
export async function insertLevels(
    repo: Repository<SalesPlanLine>,
    versionId: number,
    lines: readonly Writable[],
): Promise<Map<string, number>> {
    const idByKey = new Map<string, number>();
    let level = lines.filter(line => line.parentKey === null);
    const rest = lines.filter(line => line.parentKey !== null);
    let pending = rest;
    while (level.length > 0) {
        const saved = await repo.save(
            level.map(
                line =>
                    new SalesPlanLine({
                        versionId,
                        parentLineId: line.parentKey === null ? null : idByKey.get(line.parentKey)!,
                        kind: line.kind,
                        subjectId: line.subjectId,
                        metric: line.metric,
                        targetAmount: line.targetAmount,
                        proposalAmount: line.proposalAmount,
                        amount: line.amount,
                    }),
            ),
        );
        level.forEach((line, i) => idByKey.set(line.key, saved[i].id as number));
        const placed = new Set(level.map(line => line.key));
        level = pending.filter(line => line.parentKey !== null && placed.has(line.parentKey));
        pending = pending.filter(line => !level.includes(line));
    }
    return idByKey;
}
