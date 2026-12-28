import type { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery } from 'shared';

import { contractUrlFor } from '../request-links';

// The contract page of the commitment, which holds its signed paper; sent only for the customer-signed level.
export async function signedCommitmentUrl(
    connection: TransactionalConnection,
    ctx: RequestContext,
    managerPublicUrl: string | undefined,
    row: { contractCommitmentId: number | null; payload: { commitmentLevel?: string | null } },
): Promise<string | undefined> {
    if (row.payload.commitmentLevel !== 'customer-signed' || !row.contractCommitmentId) {
        return undefined;
    }
    const [contract] = await ctxQuery<Array<{ contractId: number }>>(
        connection,
        ctx,
        `SELECT "contractId" FROM contract_commitment WHERE id = $1`,
        [row.contractCommitmentId],
    );
    return contract && contractUrlFor(managerPublicUrl, contract.contractId);
}
