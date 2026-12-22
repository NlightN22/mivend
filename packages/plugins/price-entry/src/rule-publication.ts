import type { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQueryBounded, KEYSET_CEILING } from 'shared';

import { OWN_COUNTERPARTY } from './client-terms-read.service';
import type { DiscountRule } from './discount-rule.entity';
import { documentRuleErpId, isPortalOrigin } from './ladder-rules';
import { type LookupMemo, memoized } from './lookup-memo';

// Of the given rules, those whose document the customer has been shown; special terms and marketing activities are internal until published.
export async function shownRuleIds(
    connection: TransactionalConnection,
    ctx: RequestContext,
    ruleErpIds: string[],
    counterparty: string | null,
): Promise<Set<string>> {
    if (!counterparty || ruleErpIds.length === 0) return new Set();
    const rows = await ctxQueryBounded<{ ruleErpId: string }>(
        connection,
        ctx,
        `SELECT DISTINCT e."ruleErpId" FROM discount_registry_entry e
          WHERE e."ruleErpId" = ANY($2::text[]) AND e."status" = 'materialized' AND e."benefitType" <> 'markup'
            AND CASE WHEN EXISTS (SELECT 1 FROM marketing_activity_mechanic l WHERE l."registryEntryId" = e."id")
                THEN EXISTS (SELECT 1 FROM marketing_activity_mechanic l
                                JOIN marketing_activity m ON m."id" = l."activityId"
                              WHERE l."registryEntryId" = e."id"
                                AND m."publishedToClient" AND (m."scope" = 'all' OR (${OWN_COUNTERPARTY})))
                ELSE e."publishedToClient" AND ${OWN_COUNTERPARTY} END`,
        [counterparty, [...new Set(ruleErpIds.map(documentRuleErpId))]],
        KEYSET_CEILING,
    );
    const shown = new Set(rows.map(r => r.ruleErpId));
    return new Set(ruleErpIds.filter(id => shown.has(documentRuleErpId(id))));
}

// A rung of the portal's own terms is offered to the customer only once its document is published.
export async function publishedRungs(
    connection: TransactionalConnection,
    ctx: RequestContext,
    rules: DiscountRule[],
    counterparty: string | null,
    memo?: LookupMemo,
): Promise<DiscountRule[]> {
    const internal = rules.filter(rule => isPortalOrigin(rule.erpId)).map(rule => rule.erpId);
    if (internal.length === 0) return rules;
    const shown = await memoized(memo, `shown:${counterparty}:${internal.join(',')}`, () =>
        shownRuleIds(connection, ctx, internal, counterparty),
    );
    return rules.filter(rule => !isPortalOrigin(rule.erpId) || shown.has(rule.erpId));
}
