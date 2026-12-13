import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQueryBounded, partnerOwnerSql } from 'shared';

import { PartnerScopeService } from '../partner-scope.service';
import { PartnerOwnerLookupService } from './partner-owner-lookup.service';
import type { PartnerOwnerDto, PartnerOwnerHistoryDto } from './owner-types';

const HISTORY_CEILING = 500;
const ID_CEILING = 5_000;

const NAME = `trim(concat(a."firstName", ' ', a."lastName"))`;

@Injectable()
export class PartnerOwnerReadService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly scopes: PartnerScopeService,
        private readonly lookup: PartnerOwnerLookupService,
    ) {}

    // The caller reaches the partner through the scope; the card shows how.
    async detail(ctx: RequestContext, partnerId: number): Promise<PartnerOwnerDto> {
        const [row] = await ctxQueryBounded<{
            ownerId: string | null;
            positionId: number | null;
            positionName: string | null;
            since: string | null;
            territoryName: string | null;
        }>(
            this.connection,
            ctx,
            `SELECT ${partnerOwnerSql('$1::int')} AS "ownerId",
                (SELECT sp."id" FROM "partner_owner_assignment" oa JOIN "staff_position" sp ON sp."id" = oa."positionId"
                  WHERE oa."partnerId" = $1 AND oa."validFrom" <= CURRENT_DATE AND (oa."validTo" IS NULL OR oa."validTo" > CURRENT_DATE)) AS "positionId",
                (SELECT sp."name" FROM "partner_owner_assignment" oa JOIN "staff_position" sp ON sp."id" = oa."positionId"
                  WHERE oa."partnerId" = $1 AND oa."validFrom" <= CURRENT_DATE AND (oa."validTo" IS NULL OR oa."validTo" > CURRENT_DATE)) AS "positionName",
                (SELECT oa."validFrom"::text FROM "partner_owner_assignment" oa
                  WHERE oa."partnerId" = $1 AND oa."validFrom" <= CURRENT_DATE AND (oa."validTo" IS NULL OR oa."validTo" > CURRENT_DATE)) AS since,
                (SELECT t."name" FROM "partner_territory_member" ptm JOIN "territory" t ON t."id" = ptm."territoryId"
                  WHERE ptm."partnerId" = $1 AND ptm."kind" = 'primary' AND ptm."validFrom" <= CURRENT_DATE
                    AND (ptm."validTo" IS NULL OR ptm."validTo" > CURRENT_DATE)
                  ORDER BY ptm."validFrom", ptm."channelId", ptm."id" LIMIT 1) AS "territoryName"`,
            [partnerId],
            1,
        );
        const names = row.ownerId
            ? await this.names(ctx, [row.ownerId])
            : new Map<string, string>();
        const source = row.positionId !== null ? 'override' : row.ownerId ? 'territory' : null;
        const scope = await this.scopes.resolve(ctx);
        const me = await this.scopes.currentAdministratorId(ctx);
        const via = scope.all ? 'all' : row.ownerId !== null && row.ownerId === me ? 'own' : 'team';
        return {
            ownerAdministratorId: row.ownerId,
            ownerName: row.ownerId ? (names.get(row.ownerId) ?? null) : null,
            source,
            positionId: row.positionId,
            positionName: row.positionName,
            since: row.since,
            territoryName: source === 'territory' ? row.territoryName : null,
            visibleVia: via,
            history: await this.history(ctx, partnerId),
        };
    }

    private async history(
        ctx: RequestContext,
        partnerId: number,
    ): Promise<PartnerOwnerHistoryDto[]> {
        const rows = await ctxQueryBounded<{
            id: number;
            positionName: string;
            administratorId: string | null;
            validFrom: string;
            validTo: string | null;
            by: string | null;
        }>(
            this.connection,
            ctx,
            `SELECT oa."id", sp."name" AS "positionName", sp."administratorId", oa."validFrom"::text AS "validFrom",
                oa."validTo"::text AS "validTo", oa."createdByAdministratorId" AS by
             FROM "partner_owner_assignment" oa JOIN "staff_position" sp ON sp."id" = oa."positionId"
             WHERE oa."partnerId" = $1 ORDER BY oa."validFrom" DESC`,
            [partnerId],
            HISTORY_CEILING,
        );
        const names = await this.names(
            ctx,
            rows.flatMap(r => (r.by ? [r.by] : [])),
        );
        return rows.map(r => ({
            id: Number(r.id),
            positionName: r.positionName,
            administratorId: r.administratorId,
            validFrom: r.validFrom,
            validTo: r.validTo,
            changedByName: r.by ? (names.get(r.by) ?? null) : null,
        }));
    }

    private async names(ctx: RequestContext, ids: string[]): Promise<Map<string, string>> {
        if (ids.length === 0) return new Map();
        const rows = await ctxQueryBounded<{ id: string; name: string }>(
            this.connection,
            ctx,
            `SELECT a."id"::text AS id, ${NAME} AS name FROM "administrator" a WHERE a."id"::text = ANY($1)`,
            [ids],
            ID_CEILING,
        );
        return new Map(rows.map(r => [r.id, r.name]));
    }
}
