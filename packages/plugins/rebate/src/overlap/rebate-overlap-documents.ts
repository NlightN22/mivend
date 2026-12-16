import type { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery } from 'shared';

import type { OverlapDocumentKind, OverlapItem } from './rebate-overlap-types';

const STAMP_FIELDS: Record<OverlapDocumentKind, string> = {
    agreement: `d.scale::text, d."limitAmount", d."periodFrom", d."periodTo", d.version`,
    program: `d.scale::text, d."limitPerParticipant", d."limitProgram", d."periodFrom", d."periodTo", d.version`,
};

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
        `SELECT d.uuid, d.number, d.version, d.currency, d."periodFrom"::text AS "periodFrom", d."periodTo"::text AS "periodTo", md5(concat_ws('|', ${STAMP_FIELDS[kind]})) AS stamp,
                ${MAX_AMOUNT[kind]}::text AS "maxAmount",
                (SELECT (t.definition->>'maxRatePercent')::float8 FROM rebate_template t
                  WHERE t.uuid = d."templateUuid" ORDER BY t.version DESC LIMIT 1) AS "maxRatePercent"
           FROM ${TABLES[kind]} d WHERE d.uuid = $1 LIMIT 1`,
        [uuid],
    );
    if (!row) return null;
    return { ...row, kind, maxAmount: row.maxAmount === null ? null : Number(row.maxAmount) };
}
