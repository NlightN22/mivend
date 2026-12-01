import type { ID } from '@vendure/common/lib/shared-types';

export type OrderTargetKind =
    | 'order'
    | 'orderLine'
    | 'payment'
    | 'fulfillment'
    | 'refund'
    | 'orderNote'
    | 'customer'
    | 'customerEmail';

export type OperationArgs = Record<string, unknown>;

export interface OrderTarget {
    kind: OrderTargetKind;
    ids: (args: OperationArgs) => unknown[];
}

export type CoreOrderOperation =
    | { targets: OrderTarget[]; superAdminOnly?: string }
    | { scopedResolver: true }
    | { exempt: string };

function input(args: OperationArgs): OperationArgs {
    return (args.input ?? {}) as OperationArgs;
}

function each(list: unknown, key: string): unknown[] {
    return Array.isArray(list) ? list.map(item => (item as OperationArgs)[key]) : [];
}

const byArg = (kind: OrderTargetKind, key: string): OrderTarget => ({
    kind,
    ids: args => [args[key]],
});
const byInput = (kind: OrderTargetKind, key: string): OrderTarget => ({
    kind,
    ids: args => [input(args)[key]],
});
const draft = { targets: [byArg('order', 'orderId')] };

// Core operation that skips a mivend control: SuperAdmin only, the reason names the mivend one to use.
function superAdminOnly(reason: string, operation: CoreOrderOperation): CoreOrderOperation {
    return { ...(operation as { targets: OrderTarget[] }), superAdminOnly: reason };
}

const PAYMENT = 'use confirmPaymentReceived';
const REFUND = 'use recordPaymentRefund';
const SHIPMENT = 'the shipment is a fact of the ERP';
const DRAFT = 'staff place orders by acting as the customer';

// Every core Admin API operation that takes or returns order data (docs/access-control.md).
export const CORE_ORDER_OPERATIONS: Record<string, CoreOrderOperation> = {
    order: { targets: [byArg('order', 'id')] },
    orders: { scopedResolver: true },
    'Customer.orders': { scopedResolver: true },
    'OrderLine.order': { scopedResolver: true },
    'Allocation.orderLine': { scopedResolver: true },
    'Cancellation.orderLine': { scopedResolver: true },
    updateCustomerNote: { exempt: 'a customer note, not an order note' },
    eligibleShippingMethodsForDraftOrder: draft,
    settlePayment: superAdminOnly(PAYMENT, { targets: [byArg('payment', 'id')] }),
    cancelPayment: superAdminOnly(PAYMENT, { targets: [byArg('payment', 'id')] }),
    transitionPaymentToState: superAdminOnly(PAYMENT, { targets: [byArg('payment', 'id')] }),
    addFulfillmentToOrder: superAdminOnly(SHIPMENT, {
        targets: [{ kind: 'orderLine', ids: args => each(input(args).lines, 'orderLineId') }],
    }),
    transitionFulfillmentToState: superAdminOnly(SHIPMENT, {
        targets: [byArg('fulfillment', 'id')],
    }),
    cancelOrder: { targets: [byInput('order', 'orderId')] },
    refundOrder: superAdminOnly(REFUND, { targets: [byInput('payment', 'paymentId')] }),
    settleRefund: superAdminOnly(REFUND, { targets: [byInput('refund', 'id')] }),
    addNoteToOrder: { targets: [byInput('order', 'id')] },
    updateOrderNote: { targets: [byInput('orderNote', 'noteId')] },
    deleteOrderNote: { targets: [byArg('orderNote', 'id')] },
    transitionOrderToState: superAdminOnly(
        'orders are cancelled with cancelOrder and move on by payment and ERP facts',
        { targets: [byArg('order', 'id')] },
    ),
    setOrderCustomFields: superAdminOnly('order fields are written by their own mivend mutations', {
        targets: [byInput('order', 'id')],
    }),
    setOrderCustomer: superAdminOnly('the customer of an order is not changed by staff', {
        targets: [byInput('order', 'orderId'), byInput('customer', 'customerId')],
    }),
    modifyOrder: superAdminOnly(
        'use changeOrderLineQuantity, removeOrderLine, addOrderLineBySku or requestPriceAdjustment',
        {
            targets: [
                byInput('order', 'orderId'),
                {
                    kind: 'payment',
                    ids: args => [
                        ...each(input(args).refunds, 'paymentId'),
                        (input(args).refund as OperationArgs | undefined)?.paymentId,
                    ],
                },
            ],
        },
    ),
    addManualPaymentToOrder: superAdminOnly(PAYMENT, { targets: [byInput('order', 'orderId')] }),
    createDraftOrder: { exempt: 'creates a new order without a customer' },
    deleteDraftOrder: superAdminOnly(DRAFT, draft),
    addItemToDraftOrder: superAdminOnly(DRAFT, draft),
    adjustDraftOrderLine: superAdminOnly(DRAFT, draft),
    removeDraftOrderLine: superAdminOnly(DRAFT, {
        targets: [byArg('order', 'orderId'), byArg('orderLine', 'orderLineId')],
    }),
    setCustomerForDraftOrder: superAdminOnly(DRAFT, {
        targets: [
            byArg('order', 'orderId'),
            byArg('customer', 'customerId'),
            // Core attaches an existing customer found by this email instead of creating one.
            byInput('customerEmail', 'emailAddress'),
        ],
    }),
    setDraftOrderShippingAddress: superAdminOnly(DRAFT, draft),
    setDraftOrderBillingAddress: superAdminOnly(DRAFT, draft),
    unsetDraftOrderShippingAddress: superAdminOnly(DRAFT, draft),
    unsetDraftOrderBillingAddress: superAdminOnly(DRAFT, draft),
    setDraftOrderCustomFields: superAdminOnly(DRAFT, draft),
    applyCouponCodeToDraftOrder: superAdminOnly(DRAFT, draft),
    removeCouponCodeFromDraftOrder: superAdminOnly(DRAFT, draft),
    setDraftOrderShippingMethod: superAdminOnly(DRAFT, draft),
};

// A customerless draft belongs to no scope yet: only reading it and choosing its customer pass.
export const CUSTOMERLESS_DRAFT_OPERATIONS = new Set(['order', 'setCustomerForDraftOrder']);

export function targetIds(target: OrderTarget, args: OperationArgs): ID[] {
    return target
        .ids(args)
        .filter((id): id is ID => typeof id === 'string' || typeof id === 'number');
}
