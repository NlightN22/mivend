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
import { CheckPolicyService } from '@mivend/plugin-checks';
import { ctxQuery } from 'shared';

import { PartnerBlockService } from './partner-block.service';

export const PARTNER_BLOCKED_CHECK_CODE = 'partner.blocked';
export const PARTNER_BLOCKED_ERROR_CODE = 'error.partner-blocked';

const BUYER_SQL = `SELECT CASE WHEN cu."customFieldsCounterpartyid" ~ '^[1-9][0-9]{0,8}$' THEN cu."customFieldsCounterpartyid"::int END AS "counterpartyId"
    FROM "order" o JOIN customer cu ON cu.id = o."customerId"
    WHERE o.id = $1 AND COALESCE(o."customFieldsIsexternal", false) = false`;

let connection: TransactionalConnection;
let policies: CheckPolicyService;
let blocks: PartnerBlockService;

function initGuard(injector: Injector): void {
    connection = injector.get(TransactionalConnection);
    policies = injector.get(CheckPolicyService);
    blocks = injector.get(PartnerBlockService);
}

// The check's `cart` policy decides: only a `block` consequence refuses; an ERP-imported order is never judged.
export async function orderBlockedByPartner(ctx: RequestContext, order: Order): Promise<boolean> {
    if (order.id == null) return false;
    const [buyer] = await ctxQuery<Array<{ counterpartyId: number | null }>>(
        connection,
        ctx,
        BUYER_SQL,
        [order.id],
    );
    if (!buyer?.counterpartyId) return false;
    const policy = await policies.resolve(
        ctx,
        PARTNER_BLOCKED_CHECK_CODE,
        'cart',
        order.customFields?.branchId ?? null,
    );
    if (!policy.enabled || policy.consequence !== 'block') return false;
    return (await blocks.activeBlocksOfCounterparty(ctx, buyer.counterpartyId)).length > 0;
}

export class PartnerBlockedOrderInterceptor implements OrderInterceptor {
    init(injector: Injector): void {
        initGuard(injector);
    }

    async willAddItemToOrder(
        ctx: RequestContext,
        order: Order,
        _input: WillAddItemToOrderInput,
    ): Promise<void | string> {
        if (ctx.apiType === 'shop' && (await orderBlockedByPartner(ctx, order))) {
            return PARTNER_BLOCKED_ERROR_CODE;
        }
    }

    // Lowering or removing stays allowed so the customer can clean the cart.
    async willAdjustOrderLine(
        ctx: RequestContext,
        order: Order,
        input: WillAdjustOrderLineInput,
    ): Promise<void | string> {
        if (ctx.apiType !== 'shop' || input.quantity <= input.orderLine.quantity) return;
        if (await orderBlockedByPartner(ctx, order)) return PARTNER_BLOCKED_ERROR_CODE;
    }
}

// Placement and payment only, so an already placed order and its cancellation are never touched.
export const partnerBlockedOrderProcess: OrderProcess<OrderState> = {
    init: initGuard,
    async onTransitionStart(fromState, toState, { ctx, order }) {
        const placement =
            toState === 'ArrangingPayment' &&
            (fromState === 'AddingItems' || fromState === 'Draft');
        const payment =
            fromState === 'ArrangingPayment' &&
            (toState === 'PaymentAuthorized' || toState === 'PaymentSettled');
        if (ctx.apiType !== 'shop' || (!placement && !payment)) return;
        if (await orderBlockedByPartner(ctx, order)) return PARTNER_BLOCKED_ERROR_CODE;
    },
};
