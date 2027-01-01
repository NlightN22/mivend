import { isDeepStrictEqual } from 'node:util';

import type { BroadcastScope, OrderScopePredicate } from './notification.service';

// A broadcast of these types without any order or counterparty reference is shown to unscoped staff only.
export const REFERENCE_REQUIRED_SOURCE_TYPES = ['payment-reconciliation'];

// The scope parameters join the list query's own; a shared name would silently rebind one.
const OWN_LIST_PARAMS = [
    'ownType',
    'recipientId',
    'broadcastType',
    'gatedSourceTypes',
    'allowedGatedSourceTypes',
    'recipientType',
    'status',
    'search',
    'referenceRequiredSourceTypes',
];

function assertNoParamClash(params: Record<string, unknown>): void {
    const clash = Object.keys(params).filter(name => OWN_LIST_PARAMS.includes(name));
    if (clash.length > 0)
        throw new Error(`Scope parameter names clash with notifications: ${clash.join(', ')}`);
}

// The order governs a row that has one; else the counterparty; else only an unscoped caller sees a reference-required type.
export function broadcastScopeClause(scope: BroadcastScope): OrderScopePredicate | null {
    if (!scope.orders && !scope.counterparties) return null;
    const params: Record<string, unknown> = {
        referenceRequiredSourceTypes: REFERENCE_REQUIRED_SOURCE_TYPES,
    };
    for (const predicate of [scope.orders, scope.counterparties]) {
        if (!predicate) continue;
        assertNoParamClash(predicate.params);
        for (const [name, value] of Object.entries(predicate.params)) {
            if (name in params && !isDeepStrictEqual(params[name], value))
                throw new Error(`Scope parameter ${name} has different values in two scopes`);
            params[name] = value;
        }
    }
    const orderOk = scope.orders ? scope.orders.sql : 'TRUE';
    const counterpartyOk = scope.counterparties
        ? `notification."counterpartyId" IN (${scope.counterparties.sql})`
        : 'TRUE';
    const unreferencedOk = scope.counterparties
        ? 'notification.sourceType NOT IN (:...referenceRequiredSourceTypes)'
        : 'TRUE';
    return {
        sql: `((notification.orderId IS NOT NULL AND ${orderOk})
            OR (notification.orderId IS NULL AND notification."counterpartyId" IS NOT NULL AND ${counterpartyOk})
            OR (notification.orderId IS NULL AND notification."counterpartyId" IS NULL AND ${unreferencedOk}))`,
        params,
    };
}
