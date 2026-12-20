import type { FindOptionsWhere, Repository } from 'typeorm';

import type { ContractCommitment } from './entities/contract-commitment.entity';

const BATCH = 100;

// `change` must take the row out of `where`. Saved one by one so the change journal records each.
export async function saveMatching(
    repo: Repository<ContractCommitment>,
    where: FindOptionsWhere<ContractCommitment>,
    change: (commitment: ContractCommitment) => void,
): Promise<void> {
    for (;;) {
        const rows = await repo.find({ where, order: { id: 'ASC' }, take: BATCH });
        for (const row of rows) {
            change(row);
            await repo.save(row);
        }
        if (rows.length < BATCH) return;
    }
}
