import type { RequestContext, TransactionalConnection } from '@vendure/core';
import { In } from 'typeorm';
import { findBounded, KEYSET_CEILING } from 'shared';

import { isMarkup } from './discount-benefit';
import { DiscountGrant } from './discount-grant.entity';
import type { DiscountRule } from './discount-rule.entity';
import { ladderCandidate, thresholdProgress } from './ladder-trace';
import { type LookupMemo, memoized } from './lookup-memo';
import type { PriceTraceCollector } from './price-trace';

// DiscountRule has no counterparty column, so a grant-materialized rule must filter by the grant's
// counterparties; the grant join was display-only and once applied to every customer on the price type.
export async function filterByGrantScope(
    connection: TransactionalConnection,
    ctx: RequestContext,
    rules: DiscountRule[],
    counterpartyId: string | null,
    memo?: LookupMemo,
    trace?: PriceTraceCollector,
    onlyRefused = false,
): Promise<DiscountRule[]> {
    if (rules.length === 0) return rules;
    const ruleIds = rules.map(r => String(r.id));
    const grants = await memoized(memo, `grants:${ruleIds.join(',')}`, () =>
        findBounded(
            connection.getRepository(ctx, DiscountGrant),
            { where: { discountRuleId: In(ruleIds) }, relations: ['counterparties'] },
            KEYSET_CEILING,
        ),
    );
    const grantByRuleId = new Map<string, DiscountGrant>();
    for (const grant of grants ?? []) {
        grantByRuleId.set(grant.discountRuleId, grant);
    }
    return rules.filter(rule => {
        const grant = grantByRuleId.get(String(rule.id));
        const named =
            !!counterpartyId && !!grant?.counterparties.some(c => String(c.id) === counterpartyId);
        // A markup reaches its named recipients only, never "everyone" by a missing grant.
        const inScope = isMarkup(rule) ? named : !grant || grant.scopeType === 'all' || named;
        if (inScope && onlyRefused) return true;
        trace?.add(
            ladderCandidate(
                rule,
                grant ? 'grant' : 'ladder',
                inScope,
                inScope ? '' : 'grant-scope',
            ),
        );
        return inScope;
    });
}

// An unmet rung of somebody else's grant is traced as out of scope, never as a threshold to reach.
export async function traceUnmetRungs(
    connection: TransactionalConnection,
    ctx: RequestContext,
    unmet: DiscountRule[],
    counterpartyId: string | null,
    trace: PriceTraceCollector,
    have: {
        weightByFacet: Map<string, number>;
        amountByFacet: Map<string, number>;
        memo?: LookupMemo;
    },
): Promise<void> {
    const own = await filterByGrantScope(connection, ctx, unmet, counterpartyId, have.memo);
    for (const rule of unmet) {
        const progress = thresholdProgress(rule, have.weightByFacet, have.amountByFacet);
        const reason = own.includes(rule) ? 'threshold-not-reached' : 'grant-scope';
        trace.add(ladderCandidate(rule, 'ladder', false, reason, progress));
    }
}
