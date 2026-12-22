import { Injectable } from '@nestjs/common';
import { ForbiddenError, RequestContext, TransactionalConnection } from '@vendure/core';
import { AccessScopeService } from '@mivend/plugin-access-control';
import { CounterpartyService } from '@mivend/plugin-counterparty';
import { ctxQuery } from 'shared';

import { REACH_ALL, reachSql, type PartnerReach } from './rebate-partner-reach';

import { SETTLEMENT_SOURCE_JOIN, SOURCE_PARTNER_UUID } from './rebate-settlement-source';

// Partners a caller works with: all for a whole-company scope, those whose account owner is the caller or a subordinate
// (reporting hierarchy), or for a linked scope those linked to a counterparty the caller sees; fail closed.
@Injectable()
export class RebateVisibilityService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly accessScope: AccessScopeService,
        private readonly counterparties: CounterpartyService,
    ) {}

    // Null: every partner. Empty: none.
    async ownerIds(ctx: RequestContext): Promise<string[] | null> {
        const scope = await this.accessScope.resolvePartnerScope(ctx, true);
        if (scope.kind === 'all') return null;
        if (scope.kind === 'linked') return [];
        return this.accessScope.myTeamAdministratorIds(ctx);
    }

    async reach(ctx: RequestContext): Promise<PartnerReach> {
        const scope = await this.accessScope.resolvePartnerScope(ctx, true);
        if (scope.kind === 'all') return REACH_ALL;
        if (scope.kind === 'linked')
            return {
                owners: null,
                linked: { visible: await this.counterparties.visibleIdsSql(ctx) },
            };
        return { owners: await this.accessScope.myTeamAdministratorIds(ctx) };
    }

    // The registry switch narrowed by what the caller may see.
    async narrow(ctx: RequestContext, requested: string[] | null): Promise<PartnerReach> {
        const allowed = await this.reach(ctx);
        if (allowed.linked) return { ...allowed, owners: requested };
        if (allowed.owners === null) return { owners: requested };
        if (requested === null) return allowed;
        return { owners: requested.filter(id => allowed.owners!.includes(id)) };
    }

    async assertPartner(ctx: RequestContext, partnerUuid: string | null): Promise<void> {
        const reach = await this.reach(ctx);
        if (reach.owners === null && !reach.linked) return;
        if (!partnerUuid) throw new ForbiddenError();
        const values: unknown[] = [partnerUuid];
        const condition = reachSql(reach, 'p.id', values);
        if (condition === 'false') throw new ForbiddenError();
        const rows = await ctxQuery<unknown[]>(
            this.connection,
            ctx,
            `SELECT 1 FROM partner p WHERE p.uuid = $1 AND ${condition} LIMIT 1`,
            values,
        );
        if (rows.length === 0) throw new ForbiddenError();
    }

    async assertAgreement(ctx: RequestContext, uuid: string): Promise<void> {
        if (await this.seesAll(ctx)) return;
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
        if (await this.seesAll(ctx)) return;
        const [row] = await ctxQuery<Array<{ partnerUuid: string | null }>>(
            this.connection,
            ctx,
            `SELECT ${SOURCE_PARTNER_UUID} AS "partnerUuid" FROM rebate_settlement "st" ${SETTLEMENT_SOURCE_JOIN}
              WHERE "st"."uuid" = $1 LIMIT 1`,
            [uuid],
        );
        if (row) await this.assertPartner(ctx, row.partnerUuid);
    }

    private async seesAll(ctx: RequestContext): Promise<boolean> {
        const reach = await this.reach(ctx);
        return reach.owners === null && !reach.linked;
    }
}
