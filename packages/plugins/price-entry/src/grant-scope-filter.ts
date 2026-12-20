import type { RequestContext, TransactionalConnection } from '@vendure/core';
import { In } from 'typeorm';
import { findBounded, KEYSET_CEILING } from 'shared';

import { isMarkup } from './discount-benefit';
import { DiscountGrant } from './discount-grant.entity';
import type { DiscountRule } from './discount-rule.entity';
import { outsideScope } from './document-scope-lookup';
import { budgetExcludedRuleIds } from './marketing-budget-exclusion';
import type { DocumentScopePort } from './document-scope.port';
import { ladderCandidate, thresholdProgress } from './ladder-trace';
import { type LookupMemo, memoized } from './lookup-memo';
import type { PriceTraceCollector } from './price-trace';

// DiscountRule has no counterparty column, so a grant-materialized rule must filter by the grant's
// counterparties; the grant join was display-only and once applied to every customer on the price type.
export async function filterByGrantScope(
    connection: TransactionalConnection,
    scopes: DocumentScopePort,
    ctx: RequestContext,
    rules: DiscountRule[],
    counterpartyId: string | null,
    memo?: LookupMemo,
    trace?: PriceTraceCollector,
    onlyRefused = false,
): Promise<DiscountRule[]> {
    if (rules.length === 0) return rules;
    const grantRuleId = (rule: DiscountRule): string => String(rule.parentRuleId ?? rule.id);
    const ruleIds = [...new Set(rules.map(grantRuleId))];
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
    const named = (grant: DiscountGrant): boolean =>
        grant.scopeType === 'all' ||
        (!!counterpartyId && grant.counterparties.some(c => String(c.id) === counterpartyId));
    // The applicability scope only narrows: it is asked about grants that already take the customer.
    const outside = await outsideScope(
        scopes,
        ctx,
        [...grantByRuleId.values()].filter(named).map(g => g.sourceApprovalRequestId),
        counterpartyId,
        memo,
    );
    const spent = await budgetExcludedRuleIds(
        connection,
        ctx,
        // Only a rule its grant gives this customer can have a budget to be out of.
        rules
            .filter(r => {
                const grant = grantByRuleId.get(grantRuleId(r));
                return grant && named(grant) && !outside.has(grant.sourceApprovalRequestId);
            })
            .map(r => r.erpId),
        memo,
    );
    return rules.filter(rule => {
        const grant = grantByRuleId.get(grantRuleId(rule));
        const listed =
            !!counterpartyId && !!grant?.counterparties.some(c => String(c.id) === counterpartyId);
        const covered = !!grant && named(grant) && !outside.has(grant.sourceApprovalRequestId);
        // A markup reaches its listed recipients only, never "everyone" by a missing grant.
        const inScope = isMarkup(rule) ? listed && covered : !grant || covered;
        if (inScope && spent.has(rule.erpId)) {
            trace?.add(ladderCandidate(rule, 'grant', false, 'budget-exhausted'));
            return false;
        }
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
    scopes: DocumentScopePort,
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
    const own = await filterByGrantScope(connection, scopes, ctx, unmet, counterpartyId, have.memo);
    for (const rule of unmet) {
        const progress = thresholdProgress(rule, have.weightByFacet, have.amountByFacet);
        const reason = own.includes(rule) ? 'threshold-not-reached' : 'grant-scope';
        trace.add(ladderCandidate(rule, 'ladder', false, reason, progress));
    }
}
