import { Injectable } from '@nestjs/common';
import { ForbiddenError, RequestContext, TransactionalConnection } from '@vendure/core';
import { AccessScopeService } from '@mivend/plugin-access-control';
import { ctxQuery, partnerOwnerSql } from 'shared';

import { SETTLEMENT_SOURCE_JOIN, SOURCE_PARTNER_UUID } from './rebate-settlement-source';

// Partners a caller works with: all for a whole-company scope, else those whose account owner is the caller or a subordinate
// (reporting hierarchy, never department or branch); fail closed.
@Injectable()
export class RebateVisibilityService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly accessScope: AccessScopeService,
    ) {}

    // Null: every partner. Empty: none.
    async ownerIds(ctx: RequestContext): Promise<string[] | null> {
        const scope = await this.accessScope.resolvePartnerScope(ctx, true);
        if (scope.kind === 'all') return null;
        if (scope.kind === 'linked') return [];
        return this.accessScope.myTeamAdministratorIds(ctx);
    }

    // The registry switch narrowed by what the caller may see.
    async narrow(ctx: RequestContext, requested: string[] | null): Promise<string[] | null> {
        const allowed = await this.ownerIds(ctx);
        if (allowed === null) return requested;
        if (requested === null) return allowed;
        return requested.filter(id => allowed.includes(id));
    }

    async assertPartner(ctx: RequestContext, partnerUuid: string | null): Promise<void> {
        const allowed = await this.ownerIds(ctx);
        if (allowed === null) return;
        const [row] = partnerUuid
            ? await ctxQuery<Array<{ owner: string | null }>>(
                  this.connection,
                  ctx,
                  `SELECT ${partnerOwnerSql('p.id')}::text AS owner FROM partner p WHERE p.uuid = $1 LIMIT 1`,
                  [partnerUuid],
              )
            : [];
        if (!row?.owner || !allowed.includes(row.owner)) throw new ForbiddenError();
    }

    async assertAgreement(ctx: RequestContext, uuid: string): Promise<void> {
        if ((await this.ownerIds(ctx)) === null) return;
        const [row] = await ctxQuery<Array<{ partnerUuid: string }>>(
            this.connection,
            ctx,
            `SELECT COALESCE(a."partnerUuid", x."partnerUuid") AS "partnerUuid"
               FROM (SELECT $1::uuid AS uuid) k
               LEFT JOIN rebate_agreement a ON a.uuid = k.uuid
               LEFT JOIN rebate_program_participation x ON x.uuid = k.uuid LIMIT 1`,
            [uuid],
        );
        if (row?.partnerUuid) await this.assertPartner(ctx, row.partnerUuid);
        else throw new ForbiddenError();
    }

    // An unknown settlement passes so the caller's own not-found answer stays.
    async assertSettlement(ctx: RequestContext, uuid: string): Promise<void> {
        if ((await this.ownerIds(ctx)) === null) return;
        const [row] = await ctxQuery<Array<{ partnerUuid: string | null }>>(
            this.connection,
            ctx,
            `SELECT ${SOURCE_PARTNER_UUID} AS "partnerUuid" FROM rebate_settlement "st" ${SETTLEMENT_SOURCE_JOIN}
              WHERE "st"."uuid" = $1 LIMIT 1`,
            [uuid],
        );
        if (row) await this.assertPartner(ctx, row.partnerUuid);
    }
}
