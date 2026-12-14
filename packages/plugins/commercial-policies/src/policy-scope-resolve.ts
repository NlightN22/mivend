import { LanguageCode, RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery } from 'shared';

import { CommercialPolicyError } from './commercial-policy-error';
import type { PolicyDraftScope } from './policy-validate';
import type { PolicyScope, ScopeRef } from './types';

// Turns picked ids into stored references; labels are the server's snapshot, never the client's text.
export async function resolveScope(
    connection: TransactionalConnection,
    ctx: RequestContext,
    scope: PolicyDraftScope,
): Promise<PolicyScope> {
    const query = <T>(sql: string, params: unknown[]): Promise<T[]> =>
        ctxQuery<T[]>(connection, ctx, sql, params);
    const complete = (field: string, ids: string[], refs: ScopeRef[]): ScopeRef[] => {
        if (refs.length !== new Set(ids).size) {
            throw new CommercialPolicyError('INVALID', [{ field, code: 'unknown' }]);
        }
        return refs;
    };
    let customers: ScopeRef[] = [];
    if (scope.customerKind === 'partners') {
        customers = complete(
            'customers',
            scope.customerIds,
            await query<ScopeRef>(
                `SELECT CAST(uuid AS text) AS id, name AS label FROM partner
                  WHERE CAST(uuid AS text) = ANY($1) AND "retiredIntoPartnerId" IS NULL ORDER BY name`,
                [scope.customerIds],
            ),
        );
    } else if (scope.customerKind === 'counterparty-groups') {
        customers = complete(
            'customers',
            scope.customerIds,
            await query<ScopeRef>(
                `SELECT v.id AS id, COALESCE(NULLIF(g.name, ''), v.id) AS label
                   FROM unnest(CAST($1 AS text[])) v(id)
                   LEFT JOIN counterparty_group_erp g ON g."erpId" = v.id
                  WHERE g.id IS NOT NULL
                     OR EXISTS (SELECT 1 FROM counterparty c WHERE c."erpGroupLabel" = v.id)
                  GROUP BY v.id, g.name ORDER BY 2`,
                [scope.customerIds],
            ),
        );
    }
    let products: ScopeRef[] = [];
    if (scope.productKind === 'facet-values') {
        products = complete(
            'products',
            scope.facetValueIds,
            await query<ScopeRef>(
                `SELECT CAST(v.id AS text) AS id, COALESCE(t.name, v.code) AS label,
                        f.code AS "facetCode", v.code AS "valueCode"
                   FROM facet_value v
                   JOIN facet f ON f.id = v."facetId"
                   LEFT JOIN facet_value_translation t ON t."baseId" = v.id AND t."languageCode" = $2
                  WHERE CAST(v.id AS text) = ANY($1) ORDER BY 2`,
                [scope.facetValueIds, ctx.languageCode ?? LanguageCode.en],
            ),
        );
    }
    return {
        customers: { kind: scope.customerKind, refs: customers },
        products: { kind: scope.productKind, refs: products },
    };
}
