import type { RequestContext, TransactionalConnection } from '@vendure/core';

import { isDueForReopening } from './contract-close-rules';
import { ContractCommitment } from './entities/contract-commitment.entity';
import { Contract } from './entities/contract.entity';

// Call under `contract:<id>` with the row read under it. Only the closer writes closedOn, so only its closures are undone.
export async function reopenIfExtended(
    connection: TransactionalConnection,
    tx: RequestContext,
    contract: Contract,
    today: string,
): Promise<boolean> {
    if (!isDueForReopening(contract, today)) return false;
    const repo = connection.getRepository(tx, ContractCommitment);
    // unbounded-ok: at most 40 commitments per contract, enforced on write
    const closed = await repo.find({
        where: { contractId: Number(contract.id), closedOn: String(contract.finishedOn) },
    });
    for (const commitment of closed) {
        commitment.closedOn = null;
        await repo.save(commitment);
    }
    contract.finishedOn = null;
    await connection.getRepository(tx, Contract).save(contract);
    return true;
}
