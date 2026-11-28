import { describe, expect, it, vi } from 'vitest';
import type { Repository } from 'typeorm';

import type { SalesPlanLine } from '../../entities/sales-plan-line.entity';
import { insertLevels } from '../../line-writer';

const draft = (
    key: string,
    parentKey: string | null,
): Parameters<typeof insertLevels>[2][number] => ({
    key,
    parentKey,
    kind: 'department',
    subjectId: key,
    metric: 'turnover',
    targetAmount: 1,
    proposalAmount: null,
    amount: 1,
});

function fakeRepo(): { repo: Repository<SalesPlanLine>; batches: SalesPlanLine[][] } {
    const batches: SalesPlanLine[][] = [];
    let next = 100;
    const save = vi.fn(async (rows: SalesPlanLine[], options?: { chunk?: number }) => {
        expect(options?.chunk).toBe(1000);
        batches.push(rows);
        return rows.map(row => Object.assign(row, { id: next++ }));
    });
    return { repo: { save } as unknown as Repository<SalesPlanLine>, batches };
}

describe('insertLevels', () => {
    it('writes one batch per tree level, parents first, and links the parent ids', async () => {
        const { repo, batches } = fakeRepo();
        const ids = await insertLevels(repo, 5, [
            draft('child-2', 'root'),
            draft('grandchild', 'child-1'),
            draft('root', null),
            draft('child-1', 'root'),
        ]);
        expect(batches).toHaveLength(3);
        expect(batches[0].map(r => r.subjectId)).toEqual(['root']);
        expect(batches[1].map(r => r.subjectId).sort()).toEqual(['child-1', 'child-2']);
        expect(batches[2][0].parentLineId).toBe(ids.get('child-1'));
        expect(batches[1].every(r => r.parentLineId === ids.get('root'))).toBe(true);
        expect(batches.flat().every(r => r.versionId === 5)).toBe(true);
    });

    it('writes nothing for an empty plan', async () => {
        const { repo, batches } = fakeRepo();
        expect((await insertLevels(repo, 1, [])).size).toBe(0);
        expect(batches).toHaveLength(0);
    });

    it('asks the repository to cut a large level into chunks of 1000 rows', async () => {
        const { repo } = fakeRepo();
        const customers = Array.from({ length: 9000 }, (_, i) => draft(`c${i}`, 'root'));
        const ids = await insertLevels(repo, 1, [draft('root', null), ...customers]);
        expect(ids.size).toBe(9001);
        expect(repo.save).toHaveBeenCalledTimes(2);
    });
});
