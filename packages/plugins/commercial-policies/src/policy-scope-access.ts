import { Injectable } from '@nestjs/common';
import { Permission, RequestContext, TransactionalConnection } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';
import { CounterpartyService } from '@mivend/plugin-counterparty';
import { PartnerScopeService } from '@mivend/plugin-partners';
import { ctxQueryBounded, getRawManyBounded, partnerOwnerSql } from 'shared';

import { CommercialPolicyError } from './commercial-policy-error';
import type { PolicyDraftScope } from './policy-validate';
import type { PolicyScope } from './types';

type RefKind = 'partners' | 'counterparty-groups' | 'facet-values';

// The same rights as the directory searches behind the scope pickers.
const READ_RIGHTS: Record<RefKind, Permission[]> = {
    partners: [CustomPermission.ReadPartners.Permission],
    'counterparty-groups': [Permission.ReadCustomer, CustomPermission.ReadCounterparty.Permission],
    'facet-values': [Permission.ReadCatalog, Permission.ReadProduct, Permission.ReadFacet],
};

const added = (
    kind: string,
    ids: string[],
    saved?: PolicyScope['customers'] | PolicyScope['products'],
): string[] => {
    if (kind === 'all') return [];
    const kept = new Set(saved?.kind === kind ? saved.refs.map(ref => ref.id) : []);
    return [...new Set(ids)].filter(id => !kept.has(id));
};

// Saving turns ids into names, so a new id must be one the caller could have found by searching.
@Injectable()
export class PolicyScopeAccess {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly partners: PartnerScopeService,
        private readonly counterparties: CounterpartyService,
    ) {}

    // One refusal for a missing right, a hidden record and an unknown id.
    async assertMaySave(
        ctx: RequestContext,
        requested: PolicyDraftScope,
        saved?: PolicyScope,
    ): Promise<void> {
        const parts: Array<[string, string[]]> = [
            [
                requested.customerKind,
                added(requested.customerKind, requested.customerIds, saved?.customers),
            ],
            [
                requested.productKind,
                added(requested.productKind, requested.facetValueIds, saved?.products),
            ],
        ];
        for (const [kind, ids] of parts) {
            if (ids.length === 0) continue;
            const allowed =
                ctx.userHasPermissions(READ_RIGHTS[kind as RefKind]) &&
                (await this.allVisible(ctx, kind as RefKind, ids));
            if (!allowed) throw new CommercialPolicyError('SCOPE_REFUSED');
        }
    }

    private async allVisible(ctx: RequestContext, kind: RefKind, ids: string[]): Promise<boolean> {
        if (kind === 'partners') return this.partnersVisible(ctx, ids);
        if (kind === 'counterparty-groups') return this.groupsVisible(ctx, ids);
        return true;
    }

    private async partnersVisible(ctx: RequestContext, uuids: string[]): Promise<boolean> {
        const scope = await this.partners.resolve(ctx);
        if (scope.all) return true;
        const found = await ctxQueryBounded<{ uuid: string }>(
            this.connection,
            ctx,
            `SELECT CAST(p.uuid AS text) AS uuid FROM partner p
              WHERE CAST(p.uuid AS text) = ANY($1) AND p."retiredIntoPartnerId" IS NULL
                AND ${partnerOwnerSql('p.id')} = ANY($2)`,
            [uuids, scope.administratorIds],
        );
        return found.length === uuids.length;
    }

    // A group is visible when a counterparty the caller lists is in its subtree, as in the picker.
    private async groupsVisible(ctx: RequestContext, ids: string[]): Promise<boolean> {
        if (!(await this.counterparties.visibleIdsSql(ctx, true))) return true;
        const holders = (await this.counterparties.visibleFilteredQb(ctx, {}, true))
            .select('c."erpGroupLabel"', 'gid')
            .andWhere(`c."erpGroupLabel" <> ''`)
            .groupBy('c."erpGroupLabel"')
            .orderBy();
        const direct = await getRawManyBounded<{ gid: string }>(holders);
        const found = await ctxQueryBounded<{ gid: string }>(
            this.connection,
            ctx,
            `WITH RECURSIVE up(gid) AS (
                SELECT unnest(CAST($1 AS text[]))
                UNION
                SELECT CAST(g."parentId" AS text) FROM up
                  JOIN counterparty_group_erp g ON g."erpId" = up.gid
                 WHERE g."parentId" <> '')
             SELECT gid FROM up WHERE gid = ANY($2)`,
            [direct.map(row => row.gid), ids],
        );
        return found.length === ids.length;
    }
}
