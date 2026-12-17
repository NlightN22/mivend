import type { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery } from 'shared';

// True when the program asks for acceptance and the partner has not accepted its current terms version.
export async function termsNotAccepted(
    connection: TransactionalConnection,
    ctx: RequestContext,
    participationUuid: string,
): Promise<boolean> {
    const [row] = await ctxQuery<Array<{ missing: boolean }>>(
        connection,
        ctx,
        `SELECT p."requiresAcceptance" AND NOT EXISTS (
                    SELECT 1 FROM rebate_program_acceptance a
                     WHERE a."programUuid" = p.uuid AND a."partnerUuid" = x."partnerUuid" AND a."termsVersion" = p.version
                ) AS missing
           FROM rebate_program_participation x JOIN rebate_program p ON p.uuid = x."programUuid"
          WHERE x.uuid = $1 LIMIT 1`,
        [participationUuid],
    );
    return row?.missing ?? false;
}
