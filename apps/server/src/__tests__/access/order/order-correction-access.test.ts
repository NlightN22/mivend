import { describe, expect, it } from 'vitest';

import { admin, DENIED, staffToken } from '../harness/actors';
import type { ActorKey } from '../seed/fixture-plan';

// A missing order: a permitted role gets past @Allow and nothing is written.
const NO_ORDER = 'T_999999';

const CORRECTIONS: Record<string, string> = {
    changeOrderLineQuantity: `mutation { changeOrderLineQuantity(orderId: "${NO_ORDER}", orderLineId: "${NO_ORDER}", quantity: 1) }`,
    removeOrderLine: `mutation { removeOrderLine(orderId: "${NO_ORDER}", orderLineId: "${NO_ORDER}") }`,
    addOrderLineBySku: `mutation { addOrderLineBySku(orderId: "${NO_ORDER}", sku: "x", quantity: 1) }`,
    splitOrderLinesByStock: `mutation { splitOrderLinesByStock(orderId: "${NO_ORDER}") { kept } }`,
    orderLineQuote: `query { orderLineQuote(orderId: "${NO_ORDER}", sku: "x") { sku } }`,
    setOrderDelivery: `mutation { setOrderDelivery(orderId: "${NO_ORDER}", method: PICKUP) }`,
    setOrderContract: `mutation { setOrderContract(orderId: "${NO_ORDER}", contractId: "x") { __typename } }`,
    confirmOrder: `mutation { confirmOrder(orderId: "${NO_ORDER}", reservationDays: 3) { id } }`,
    releaseOrderReservation: `mutation { releaseOrderReservation(orderId: "${NO_ORDER}") }`,
};

const refused = async (key: ActorKey, document: string): Promise<boolean> => {
    const result = await admin(await staffToken(key), document);
    return result.errors.some(e => DENIED.test(e));
};

describe('order corrections are operator and manager work', () => {
    it.each(Object.entries(CORRECTIONS))('%s refuses a department head', async (_, document) => {
        expect(await refused('head-a', document)).toBe(true);
    });

    it.each(Object.entries(CORRECTIONS))(
        '%s is open to operator, manager and director',
        async (_, document) => {
            for (const key of ['operator-a', 'manager-a', 'director'] as const) {
                expect(await refused(key, document), key).toBe(false);
            }
        },
    );
});
