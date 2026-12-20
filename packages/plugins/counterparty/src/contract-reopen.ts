import type { RequestContext, TransactionalConnection } from '@vendure/core';

import { isDueForReopening } from './contract-close-rules';
import { saveMatching } from './contract-commitment-batch';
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
    await saveMatching(
        connection.getRepository(tx, ContractCommitment),
        { contractId: Number(contract.id), closedOn: String(contract.finishedOn) },
        commitment => (commitment.closedOn = null),
    );
    contract.finishedOn = null;
    await connection.getRepository(tx, Contract).save(contract);
    return true;
}
