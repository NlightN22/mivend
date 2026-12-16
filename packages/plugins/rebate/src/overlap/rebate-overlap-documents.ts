import type { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery } from 'shared';

import type { OverlapDocumentKind, OverlapItem } from './rebate-overlap-types';

// Every column of the document except identity, state and bookkeeping counts, so a new payout field is covered without a change here.
const NOISE = `ARRAY['id','uuid','number','status','createdAt','updatedAt','approvalRequestId','publishedToClient','createdByUserId']::text[]`;

const ROW_STAMP = `(to_jsonb(d) - ${NOISE})::text`;

const SCOPE_VERSIONS = `COALESCE((SELECT string_agg(s.purpose || ':' || s.version, ',' ORDER BY s.purpose)
            FROM applicability_scope s WHERE s."ownerUuid" = d.uuid), '')`;

const TABLES: Record<OverlapDocumentKind, string> = {
    agreement: 'rebate_agreement',
    program: 'rebate_program',
};

const MAX_AMOUNT: Record<OverlapDocumentKind, string> = {
    agreement: `d."limitAmount"`,
    program: `d."limitPerParticipant"`,
};

// The document as the approval freezes it; null when it does not exist. Names come from the two fixed maps above, never from input.
export async function readOverlapItem(
    connection: TransactionalConnection,
    ctx: RequestContext,
    kind: OverlapDocumentKind,
    uuid: string,
): Promise<OverlapItem | null> {
    const [row] = await ctxQuery<
        Array<Omit<OverlapItem, 'kind' | 'maxAmount'> & { maxAmount: string | null }>
    >(
        connection,
        ctx,
        `SELECT d.uuid, d.number, d.version, d.currency, d."periodFrom"::text AS "periodFrom", d."periodTo"::text AS "periodTo", md5(concat_ws('|', ${ROW_STAMP}, ${SCOPE_VERSIONS})) AS stamp,
                ${MAX_AMOUNT[kind]}::text AS "maxAmount",
                (SELECT (t.definition->>'maxRatePercent')::float8 FROM rebate_template t
                  WHERE t.uuid = d."templateUuid" ORDER BY t.version DESC LIMIT 1) AS "maxRatePercent"
           FROM ${TABLES[kind]} d WHERE d.uuid = $1 LIMIT 1`,
        [uuid],
    );
    if (!row) return null;
    return { ...row, kind, maxAmount: row.maxAmount === null ? null : Number(row.maxAmount) };
}
