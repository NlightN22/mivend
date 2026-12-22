import type { Order, RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQueryBounded, KEYSET_CEILING } from 'shared';

import { documentRuleErpId, isPortalOrigin } from './ladder-rules';
import { type LookupMemo, memoized } from './lookup-memo';

export const BUDGET_ORDER_KEY = 'budget:order';
// Set for the pass that measures what an order would take: only the documents it names are hidden.
export const BUDGET_MEASURE_KEY = 'budget:measure';

export const NEW_ORDER_STATES = ['Created', 'AddingItems', 'Draft'];

// Rules of activities that must not price this order (docs/special-terms-and-marketing.md "Budget").
export async function budgetExcludedRuleIds(
    connection: TransactionalConnection,
    ctx: RequestContext,
    ruleErpIds: string[],
    memo?: LookupMemo,
): Promise<Set<string>> {
    const documents = [...new Set(ruleErpIds.filter(isPortalOrigin).map(documentRuleErpId))];
    if (documents.length === 0) return new Set();
    if (memo?.has(BUDGET_MEASURE_KEY)) {
        const hidden = await memoized(memo, BUDGET_MEASURE_KEY, async () => new Set<string>());
        return new Set(ruleErpIds.filter(id => hidden.has(documentRuleErpId(id))));
    }
    const order = await memoized<Order | null>(memo, BUDGET_ORDER_KEY, async () => null);
    const orderId = order?.id != null ? Number(order.id) : null;
    const isNew = !order || NEW_ORDER_STATES.includes(order.state);
    // One batched question for the documents not yet answered in this memo, so cards and lines never ask again.
    const key = (document: string): string => `budget:${String(orderId)}:${document}`;
    const missing = documents.filter(document => !memo?.has(key(document)));
    const batch = spentDocuments(connection, ctx, missing, orderId, isNew);
    const answers = await Promise.all(
        documents.map(d => memoized(memo, key(d), async () => (await batch).has(d))),
    );
    const excluded = new Set(documents.filter((_document, i) => answers[i]));
    return new Set(ruleErpIds.filter(id => excluded.has(documentRuleErpId(id))));
}

async function spentDocuments(
    connection: TransactionalConnection,
    ctx: RequestContext,
    documents: string[],
    orderId: number | null,
    isNew: boolean,
): Promise<Set<string>> {
    if (documents.length === 0) return new Set();
    const rows = await ctxQueryBounded<{ ruleErpId: string }>(
        connection,
        ctx,
        `SELECT e."ruleErpId" FROM discount_registry_entry e
           JOIN marketing_activity_mechanic l ON l."registryEntryId" = e."id"
           JOIN marketing_activity m ON m."id" = l."activityId"
          WHERE m."budget" IS NOT NULL AND e."ruleErpId" = ANY($1::text[])
            AND (EXISTS (SELECT 1 FROM marketing_budget_consumption r
                          WHERE r."activityId" = m."id" AND r."orderId" = $2 AND r."status" = 'refused'
                            AND (NOT $3::boolean OR r."amount" + (SELECT COALESCE(SUM(c."amount"), 0)
                                  FROM marketing_budget_consumption c
                                 WHERE c."activityId" = m."id" AND c."status" = 'reserved') > m."budget"))
              OR ($3::boolean
                  AND NOT EXISTS (SELECT 1 FROM marketing_budget_consumption r
                          WHERE r."activityId" = m."id" AND r."orderId" = $2 AND r."status" = 'reserved')
                  AND (SELECT COALESCE(SUM(c."amount"), 0) FROM marketing_budget_consumption c
                        WHERE c."activityId" = m."id" AND c."status" = 'reserved') >= m."budget"))`,
        [documents, orderId ?? -1, isNew],
        KEYSET_CEILING,
    );
    return new Set(rows.map(r => r.ruleErpId));
}
