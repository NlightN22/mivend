import { beforeAll, describe, expect, it } from 'vitest';

import { admin, staffToken } from '../harness/actors';
import { STAFF, VISIBLE_ORDERS, type ActorKey } from '../seed/fixture-plan';
import { ALL_ORDERS, orderOf } from './order-queries';

const SUPERADMIN_ONLY = /superadmin only|not currently authorized/i;
const MISSING = '999999999';

// Core Admin API operations that skip a mivend control; only the superadmin may call them (#437).
const RESTRICTED: Array<[string, (o: string) => string]> = [
    [
        'addManualPaymentToOrder',
        o =>
            `mutation { addManualPaymentToOrder(input: { orderId: "${o}", method: "offline-terms", metadata: {} }) { __typename } }`,
    ],
    ['settlePayment', o => `mutation { settlePayment(id: "${o}") { __typename } }`],
    ['cancelPayment', o => `mutation { cancelPayment(id: "${o}") { __typename } }`],
    [
        'transitionPaymentToState',
        o => `mutation { transitionPaymentToState(id: "${o}", state: "Settled") { __typename } }`,
    ],
    [
        'refundOrder',
        o =>
            `mutation { refundOrder(input: { paymentId: "${o}", amount: 1, reason: "probe" }) { __typename } }`,
    ],
    [
        'modifyOrder',
        o =>
            `mutation { modifyOrder(input: { orderId: "${o}", dryRun: false, adjustOrderLines: [] }) { __typename } }`,
    ],
    [
        'setOrderCustomFields',
        o => `mutation { setOrderCustomFields(input: { id: "${o}", customFields: {} }) { id } }`,
    ],
    [
        'setOrderCustomer',
        o => `mutation { setOrderCustomer(input: { orderId: "${o}", customerId: "${o}" }) { id } }`,
    ],
    [
        'transitionOrderToState',
        o => `mutation { transitionOrderToState(id: "${o}", state: "Cancelled") { __typename } }`,
    ],
    [
        'addFulfillmentToOrder',
        o =>
            `mutation { addFulfillmentToOrder(input: { lines: [{ orderLineId: "${o}", quantity: 1 }], handler: { code: "x", arguments: [] } }) { __typename } }`,
    ],
    [
        'transitionFulfillmentToState',
        o =>
            `mutation { transitionFulfillmentToState(id: "${o}", state: "Shipped") { __typename } }`,
    ],
    ['deleteDraftOrder', o => `mutation { deleteDraftOrder(orderId: "${o}") { result } }`],
    [
        'addItemToDraftOrder',
        o =>
            `mutation { addItemToDraftOrder(orderId: "${o}", input: { productVariantId: "1", quantity: 1 }) { __typename } }`,
    ],
    [
        'adjustDraftOrderLine',
        o =>
            `mutation { adjustDraftOrderLine(orderId: "${o}", input: { orderLineId: "1", quantity: 1 }) { __typename } }`,
    ],
    [
        'removeDraftOrderLine',
        o => `mutation { removeDraftOrderLine(orderId: "${o}", orderLineId: "1") { __typename } }`,
    ],
    [
        'setCustomerForDraftOrder',
        o =>
            `mutation { setCustomerForDraftOrder(orderId: "${o}", customerId: "1") { __typename } }`,
    ],
    [
        'setDraftOrderShippingMethod',
        o =>
            `mutation { setDraftOrderShippingMethod(orderId: "${o}", shippingMethodId: "1") { __typename } }`,
    ],
    [
        'applyCouponCodeToDraftOrder',
        o =>
            `mutation { applyCouponCodeToDraftOrder(orderId: "${o}", couponCode: "x") { __typename } }`,
    ],
];

describe('core order operations that skip a mivend control', () => {
    let superadmin: string;
    beforeAll(async () => {
        superadmin = await staffToken('superadmin');
    });

    describe.each(STAFF.map(s => s.key))('for %s', (key: ActorKey) => {
        let token: string;
        beforeAll(async () => {
            token = await staffToken(key);
        });

        it.each(RESTRICTED)('%s is refused even on a visible order', async (_name, query) => {
            const visible = orderOf(VISIBLE_ORDERS[key][0] ?? ALL_ORDERS[0]).id;
            const result = await admin(token, query(visible));
            expect(result.errors.join(' ')).toMatch(SUPERADMIN_ONLY);
        });
    });

    it.each(RESTRICTED)('%s passes the gate for the superadmin', async (_name, query) => {
        const result = await admin(superadmin, query(MISSING));
        expect(result.errors.join(' ')).not.toMatch(/superadmin only/i);
    });
});
