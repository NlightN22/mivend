import type { RequestContext, TransactionalConnection } from '@vendure/core';
import type { ReportingHierarchyService } from '@mivend/plugin-access-control';
import { ctxQuery, partnerOwnerSql } from 'shared';

// After a declined application the client waits before filing the next one (owner-visible default, ADR-010).
export const REAPPLY_PAUSE_HOURS = 24;

export const reapplyAfter = (declinedAt: Date): Date =>
    new Date(declinedAt.getTime() + REAPPLY_PAUSE_HOURS * 3_600_000);

// A client has no ERP id: the partner's responsible manager files the request on the client's behalf.
// A head is refused: Work skips the approver step of an initiator who holds it, so a head's click would approve itself.
export async function partnerManagerErpId(
    connection: TransactionalConnection,
    ctx: RequestContext,
    partnerUuid: string,
    hierarchy: ReportingHierarchyService,
): Promise<string | null> {
    const [row] = await ctxQuery<Array<{ administratorId: string; erpId: string | null }>>(
        connection,
        ctx,
        `SELECT a.id::text AS "administratorId", a."customFieldsErpid" AS "erpId" FROM partner pt
           JOIN administrator a ON a.id::text = ${partnerOwnerSql('pt.id')}::text AND a."deletedAt" IS NULL
          WHERE pt.uuid = $1
          LIMIT 1`,
        [partnerUuid],
    );
    if (!row?.erpId) return null;
    const team = await hierarchy.team(ctx, row.administratorId);
    return team.erpIds.length > 1 ? null : row.erpId;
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
