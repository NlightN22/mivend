import { Injectable } from '@nestjs/common';
import type { Permission } from '@vendure/common/lib/generated-types';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';
import { ctxQueryBounded, partnerOwnerSql } from 'shared';

import { PartnerScopeService } from './partner-scope.service';

export interface CounterpartyPartnerRef {
    id: string;
    number: string;
    name: string;
}

const ID_CEILING = 5_000;

// The current partner of each counterparty the caller may open; a partner outside the scope is simply absent.
@Injectable()
export class CounterpartyPartnerLookupService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly scopes: PartnerScopeService,
    ) {}

    async visiblePartnersOf(
        ctx: RequestContext,
        counterpartyIds: readonly number[],
    ): Promise<Map<number, CounterpartyPartnerRef>> {
        const none = new Map<number, CounterpartyPartnerRef>();
        const permission = CustomPermission.ReadPartners.Permission as Permission;
        if (!counterpartyIds.length || !ctx.userHasPermissions([permission])) return none;
        const scope = await this.scopes.resolve(ctx);
        if (!scope.all && !scope.administratorIds.length) return none;
        const rows = await ctxQueryBounded<{
            counterpartyId: number;
            id: number;
            number: string;
            name: string;
        }>(
            this.connection,
            ctx,
            `SELECT pc."counterpartyId", p."id", p."number", p."name"
             FROM "partner_counterparty" pc
             JOIN "partner" p ON p."id" = pc."partnerId" AND p."retiredIntoPartnerId" IS NULL
             WHERE pc."validTo" IS NULL AND pc."counterpartyId" = ANY($1::int[])
               ${scope.all ? '' : `AND ${partnerOwnerSql('p."id"')} = ANY($2)`}`,
            scope.all ? [counterpartyIds] : [counterpartyIds, scope.administratorIds],
            ID_CEILING,
        );
        return new Map(
            rows.map(row => [
                Number(row.counterpartyId),
                { id: String(row.id), number: row.number, name: row.name },
            ]),
        );
    }
}
