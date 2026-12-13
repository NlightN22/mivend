import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery } from 'shared';

// The participant rules are a saved scope of partners owned by the program.
export async function programScopeUuid(
    connection: TransactionalConnection,
    ctx: RequestContext,
    programUuid: string,
): Promise<string | null> {
    const [row] = await ctxQuery<Array<{ uuid: string }>>(
        connection,
        ctx,
        `SELECT uuid FROM applicability_scope
          WHERE "ownerType" = 'rebate-program' AND "ownerUuid" = $1 AND purpose = 'main' AND "subjectType" = 'partner' LIMIT 1`,
        [programUuid],
    );
    return row?.uuid ?? null;
}
