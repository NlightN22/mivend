import { Injectable, OnModuleInit } from '@nestjs/common';
import { ID } from '@vendure/common/lib/shared-types';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';
import { PortalPartnerGate, type CurrentPartnerRef } from '@mivend/plugin-counterparty';
import { ctxQuery, partnerOwnerSql, withAggregateLock } from 'shared';

import { linkLockKey } from './partner-link.service';
import { canSeePartner } from './partner-rules';
import { PartnerReadService } from './partner-read.service';
import { PartnerScopeService } from './partner-scope.service';

interface PartnerRow {
    counterpartyId: string;
    id: string;
    number: string;
    name: string;
    responsible: string | null;
}

// A current partner is an open link whose partner is not retired.
const currentPartnerSql = (alias: string): string => `EXISTS (SELECT 1 FROM partner_counterparty pc
    JOIN partner p ON p.id = pc."partnerId" WHERE pc."counterpartyId" = ${alias}.id
    AND pc."validTo" IS NULL AND p."retiredIntoPartnerId" IS NULL)`;

@Injectable()
export class PortalPartnerSourceService implements OnModuleInit {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly gate: PortalPartnerGate,
        private readonly scopes: PartnerScopeService,
        private readonly partners: PartnerReadService,
    ) {}

    onModuleInit(): void {
        this.gate.register({
            currentPartnerSql,
            currentPartners: (ctx, ids) => this.currentPartners(ctx, ids),
            hasCurrentPartner: (ctx, counterpartyId, options) =>
                options.lock
                    ? withAggregateLock(
                          this.connection,
                          ctx,
                          linkLockKey(Number(counterpartyId)),
                          tx => this.read(tx, counterpartyId),
                      )
                    : this.read(ctx, counterpartyId),
        });
    }

    private async currentPartners(
        ctx: RequestContext,
        counterpartyIds: readonly number[],
    ): Promise<Map<string, CurrentPartnerRef>> {
        if (!counterpartyIds.length) return new Map();
        const rows = await ctxQuery<PartnerRow[]>(
            this.connection,
            ctx,
            `SELECT pc."counterpartyId"::text AS "counterpartyId",
                    p.id::text AS id, p.number, p.name, ${partnerOwnerSql('p.id')}::text AS responsible
             FROM partner_counterparty pc JOIN partner p ON p.id = pc."partnerId"
             WHERE pc."counterpartyId" = ANY($1::int[]) AND pc."validTo" IS NULL
               AND p."retiredIntoPartnerId" IS NULL LIMIT $2`,
            [counterpartyIds, counterpartyIds.length],
        );
        if (!rows.length) return new Map();
        const mayRead = ctx.userHasPermissions([CustomPermission.ReadPartners.Permission]);
        const scope = await this.scopes.resolve(ctx);
        const linked = new Set(
            mayRead && scope.linked
                ? await this.partners.visibleIds(
                      ctx,
                      rows.map(r => Number(r.id)),
                  )
                : [],
        );
        return new Map(
            rows.map(r => [
                r.counterpartyId,
                mayRead && (canSeePartner(scope, r.responsible) || linked.has(Number(r.id)))
                    ? { id: r.id, number: r.number, name: r.name }
                    : { id: null, number: null, name: null },
            ]),
        );
    }

    private async read(ctx: RequestContext, counterpartyId: ID): Promise<boolean> {
        const rows = await ctxQuery<unknown[]>(
            this.connection,
            ctx,
            `SELECT 1 FROM partner_counterparty pc JOIN partner p ON p.id = pc."partnerId"
             WHERE pc."counterpartyId" = $1 AND pc."validTo" IS NULL
               AND p."retiredIntoPartnerId" IS NULL LIMIT 1`,
            [Number(counterpartyId)],
        );
        return rows.length > 0;
    }
}
