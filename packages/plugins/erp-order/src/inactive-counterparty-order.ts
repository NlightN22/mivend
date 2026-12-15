import type {
    Injector,
    Order,
    OrderInterceptor,
    OrderProcess,
    OrderState,
    RequestContext,
    WillAddItemToOrderInput,
    WillAdjustOrderLineInput,
} from '@vendure/core';
import { TransactionalConnection } from '@vendure/core';
import { ctxQuery } from 'shared';

export const COUNTERPARTY_INACTIVE_CODE = 'error.counterparty-inactive';

const INACTIVE_SQL = `SELECT 1 AS found FROM "order" o
    JOIN customer cu ON cu.id = o."customerId"
    JOIN counterparty c ON c.id = CASE WHEN cu."customFieldsCounterpartyid" ~ '^[1-9][0-9]{0,8}$' THEN cu."customFieldsCounterpartyid"::int END
    WHERE o.id = $1 AND NOT c."isActive" AND COALESCE(o."customFieldsIsexternal", false) = false
    LIMIT 1`;

// An ERP-imported order is never judged; the counterparty is read fresh, so a reactivation orders normally again.
export async function orderCounterpartyInactive(
    connection: TransactionalConnection,
    ctx: RequestContext,
    orderId: unknown,
): Promise<boolean> {
    if (orderId == null) return false;
    return (await ctxQuery<unknown[]>(connection, ctx, INACTIVE_SQL, [orderId])).length > 0;
}

// Owner rule: no order under a counterparty the ERP marked inactive. Customer (shop API) only; staff acting uses their own gate.
export class InactiveCounterpartyOrderInterceptor implements OrderInterceptor {
    private connection!: TransactionalConnection;

    init(injector: Injector): void {
        this.connection = injector.get(TransactionalConnection);
    }

    async willAddItemToOrder(
        ctx: RequestContext,
        order: Order,
        _input: WillAddItemToOrderInput,
    ): Promise<void | string> {
        if (ctx.apiType !== 'shop') return;
        if (await orderCounterpartyInactive(this.connection, ctx, order.id)) {
            return COUNTERPARTY_INACTIVE_CODE;
        }
    }

    // Lowering or removing stays allowed so the customer can clean the cart.
    async willAdjustOrderLine(
        ctx: RequestContext,
        order: Order,
        input: WillAdjustOrderLineInput,
    ): Promise<void | string> {
        if (ctx.apiType !== 'shop' || input.quantity <= input.orderLine.quantity) return;
        if (await orderCounterpartyInactive(this.connection, ctx, order.id)) {
            return COUNTERPARTY_INACTIVE_CODE;
        }
    }
}

let connection: TransactionalConnection;

// Placement and payment only: orders already placed (later states) and cancellations are never touched.
export const inactiveCounterpartyProcess: OrderProcess<OrderState> = {
    init(injector: Injector) {
        connection = injector.get(TransactionalConnection);
    },
    async onTransitionStart(fromState, toState, { ctx, order }) {
        const placement =
            toState === 'ArrangingPayment' &&
            (fromState === 'AddingItems' || fromState === 'Draft');
        const payment =
            fromState === 'ArrangingPayment' &&
            (toState === 'PaymentAuthorized' || toState === 'PaymentSettled');
        if (ctx.apiType !== 'shop' || (!placement && !payment)) return;
        if (await orderCounterpartyInactive(connection, ctx, order.id)) {
            return COUNTERPARTY_INACTIVE_CODE;
        }
    },
};
