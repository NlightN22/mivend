import type { Repository } from 'typeorm';

import { SalesPlanLine } from './entities/sales-plan-line.entity';
import type { LineDraft } from './line-tree';

type Writable = Omit<LineDraft, 'key' | 'parentKey'> & { key: string; parentKey: string | null };

// Chunks keep one INSERT under PostgreSQL's 65535 bind parameters (about 8 columns per row).
const INSERT_CHUNK = 1000;

// A few INSERTs per tree level instead of one per line; a parent level is stored before its children.
export async function insertLevels(
    repo: Repository<SalesPlanLine>,
    versionId: number,
    lines: readonly Writable[],
    rootParentId: number | null = null,
    existing: ReadonlyMap<string, number> = new Map(),
): Promise<Map<string, number>> {
    const idByKey = new Map<string, number>(existing);
    const isRoot = (line: Writable): boolean =>
        line.parentKey === null || existing.has(line.parentKey);
    let level = lines.filter(isRoot);
    let pending = lines.filter(line => !isRoot(line));
    while (level.length > 0) {
        const entities = level.map(
            line =>
                new SalesPlanLine({
                    versionId,
                    parentLineId:
                        line.parentKey === null ? rootParentId : idByKey.get(line.parentKey)!,
                    kind: line.kind,
                    subjectId: line.subjectId,
                    metric: line.metric,
                    targetAmount: line.targetAmount,
                    proposalAmount: line.proposalAmount,
                    amount: line.amount,
                }),
        );
        const saved = await repo.save(entities, { chunk: INSERT_CHUNK });
        level.forEach((line, i) => idByKey.set(line.key, saved[i].id as number));
        const placed = new Set(level.map(line => line.key));
        const next: Writable[] = [];
        const rest: Writable[] = [];
        for (const line of pending) (placed.has(line.parentKey as string) ? next : rest).push(line);
        level = next;
        pending = rest;
    }
    return idByKey;
}
