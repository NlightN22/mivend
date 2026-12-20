import type { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery, partnerOwnerSql } from 'shared';

// A client has no ERP id: the partner's responsible manager files the request on the client's behalf.
export async function partnerManagerErpId(
    connection: TransactionalConnection,
    ctx: RequestContext,
    partnerUuid: string,
): Promise<string | null> {
    const [row] = await ctxQuery<Array<{ erpId: string | null }>>(
        connection,
        ctx,
        `SELECT a."customFieldsErpid" AS "erpId" FROM partner pt
           JOIN administrator a ON a.id::text = ${partnerOwnerSql('pt.id')}::text AND a."deletedAt" IS NULL
          WHERE pt.uuid = $1 LIMIT 1`,
        [partnerUuid],
    );
    return row?.erpId || null;
}

// Internal by default: the client applies only to a published programme and rejoins only a participation it can see.
export async function isVisibleToClient(
    connection: TransactionalConnection,
    ctx: RequestContext,
    programUuid: string,
    participationUuid: string | null,
): Promise<boolean> {
    const [row] = await ctxQuery<Array<{ visible: boolean }>>(
        connection,
        ctx,
        `SELECT p."publishedToClient" AND ($2::uuid IS NULL OR COALESCE(x."publishedToClient", false)) AS visible
           FROM rebate_program p LEFT JOIN rebate_program_participation x ON x.uuid = $2::uuid
          WHERE p.uuid = $1 LIMIT 1`,
        [programUuid, participationUuid],
    );
    return !!row?.visible;
}
