import { beforeEach, describe, expect, it } from 'vitest';

import type { OrderConfirmability, OrderConfirmBlocker } from '../../order-confirmability.types';
import {
    PolicyM,
    ResultM,
    TermRequestM,
    useConfirmabilityHarness,
} from './order-confirmability.harness';
import {
    mockCtx,
    TestOrder,
    TestOrderCustomFields,
    TestOrderLine,
    TestProductVariant,
    TestReservation,
    TestStockLevel,
} from './reserve-order.harness';

const { h, world, build } = useConfirmabilityHarness('order_confirmability');

beforeEach(async () => {
    world.failing.clear();
    Object.assign(world, {
        counterparty: true,
        contract: true,
        multiple: 1,
        actorErpId: 'erp-user',
        visibleBranch: null,
    });
    await h.dataSource.query(
        'TRUNCATE confirm_test_check_policy, confirm_test_check_result, confirm_test_term_request',
    );
});

async function seed(
    options: {
        fields?: Partial<TestOrderCustomFields>;
        state?: string;
        lines?: boolean;
        productId?: string;
    } = {},
): Promise<string> {
    await h.dataSource.getRepository(TestStockLevel).save({
        productVariantId: 'variant-1',
        stockLocationId: h.location.id,
        stockOnHand: 5,
        stockAllocated: 0,
    });
    const order = await h.dataSource.getRepository(TestOrder).save({
        customerId: 'customer-1',
        state: options.state ?? 'PaymentAuthorized',
        customFields: { branchId: 'branch-a', ...options.fields },
    });
    if (options.lines !== false) {
        const variant = options.productId
            ? await h.dataSource
                  .getRepository(TestProductVariant)
                  .save({ productId: options.productId, customFields: {} })
            : h.productVariant;
        await h.dataSource.getRepository(TestOrderLine).save({
            orderId: order.id,
            productVariantId: 'variant-1',
            productVariantEntityId: variant.id,
            quantity: 3,
        });
    }
    return String(order.id);
}

const read = (orderId: string): Promise<OrderConfirmability> =>
    build().confirmability.forOrder(mockCtx, orderId);

// What reserveOrder itself does with the same facts: rows, nothing, or a refusal.
const reserve = (orderId: string): Promise<string> =>
    build()
        .reservations.reserveOrder(mockCtx, orderId, 3, 'manual')
        .then(rows => (rows.length > 0 ? 'reserved' : 'nothing'))
        .catch(() => 'refused');

const snapshot = async (orderId: string): Promise<Record<string, unknown>> => ({
    order: await h.dataSource.getRepository(TestOrder).findOneBy({ id: orderId }),
    reservations: await h.dataSource.getRepository(TestReservation).count(),
    policies: await h.dataSource.getRepository(PolicyM).count(),
    results: await h.dataSource.getRepository(ResultM).count(),
    terms: await h.dataSource.getRepository(TermRequestM).count(),
});

describe('orderConfirmability (integration, real Postgres)', () => {
    it('a clean order is confirmable, and reserveOrder agrees', async () => {
        const orderId = await seed();
        expect(await read(orderId)).toEqual({ allowed: true, reasons: [] });
        expect(await reserve(orderId)).toBe('reserved');
    });

    it.each<[OrderConfirmBlocker, () => Promise<string>, string]>([
        [
            'APPROVAL_PENDING',
            () => seed({ fields: { approvalState: 'AWAITING_APPROVAL' } }),
            'refused',
        ],
        [
            'APPROVAL_NOT_PASSED',
            () => seed({ fields: { approvalState: 'NEEDS_MANAGER_DECISION' } }),
            'refused',
        ],
        ['EXTERNAL_ORDER', () => seed({ fields: { isExternal: true } }), 'refused'],
        ['NO_LINES', () => seed({ lines: false }), 'refused'],
        ['CANCELLED', () => seed({ state: 'Cancelled' }), 'refused'],
        ['ALREADY_PROCESSED', () => seed({ fields: { reservationState: 'RESERVED' } }), 'nothing'],
        ['HELD_BY_CHECKS', () => (world.failing.add('hold'), seed()), 'refused'],
        ['CHECKS_UNAVAILABLE', () => (world.failing.add('throw'), seed()), 'refused'],
        ['INVALID_MULTIPLICITY', () => ((world.multiple = 2), seed()), 'refused'],
        ['ERP_COUNTERPARTY_MISSING', () => ((world.counterparty = false), seed()), 'refused'],
        ['ERP_CONTRACT_MISSING', () => ((world.contract = false), seed()), 'refused'],
        ['ERP_LINE_DATA_MISSING', () => seed({ productId: 'product-unknown' }), 'refused'],
    ])('%s is reported, and reserveOrder does not reserve', async (reason, arrange, outcome) => {
        const orderId = await arrange();
        expect(await read(orderId)).toEqual({ allowed: false, reasons: [reason] });
        expect(await reserve(orderId)).toBe(outcome);
    });

    // These three are refusals of the filing step or of the portal, not of reserveOrder.
    it('reports an ERP-registered order, an open term request and a caller without an ERP user', async () => {
        const registered = await seed({ fields: { erpOrderId: 'erp-order-1' } });
        expect((await read(registered)).reasons).toEqual(['ERP_REGISTERED']);

        const waiting = await seed();
        await h.dataSource
            .getRepository(TermRequestM)
            .save({ orderId: waiting, status: 'submitted' });
        expect((await read(waiting)).reasons).toEqual(['TERM_REQUEST_OPEN']);

        world.actorErpId = null;
        expect((await read(await seed())).reasons).toEqual(['NO_ERP_USER']);
    });

    it('lists every reason that applies at once', async () => {
        world.failing.add('hold');
        world.contract = false;
        const orderId = await seed({ fields: { approvalState: 'AWAITING_APPROVAL' } });
        expect((await read(orderId)).reasons).toEqual([
            'APPROVAL_PENDING',
            'HELD_BY_CHECKS',
            'ERP_CONTRACT_MISSING',
        ]);
    });

    it.each(['send-only', 'checkout-hold'] as const)(
        'a %s hold does not forbid the confirmation',
        async name => {
            world.failing.add(name);
            const orderId = await seed();
            expect(await read(orderId)).toEqual({ allowed: true, reasons: [] });
            expect(await reserve(orderId)).toBe('reserved');
        },
    );

    it('an order with an active reservation is only stamped, so holds and gaps do not apply', async () => {
        const orderId = await seed();
        expect(await reserve(orderId)).toBe('reserved');
        world.failing.add('hold');
        world.contract = false;
        expect(await read(orderId)).toEqual({ allowed: true, reasons: [] });
    });

    it.each(['hold', 'throw'] as const)('writes nothing, also when the checks %s', async name => {
        world.failing.add(name);
        const orderId = await seed();
        const before = await snapshot(orderId);
        await read(orderId);
        await new Promise(resolve => setImmediate(resolve));
        expect(await snapshot(orderId)).toEqual(before);
    });

    it('follows a changed policy without storing a result', async () => {
        world.failing.add('hold');
        const orderId = await seed();
        await h.dataSource.getRepository(PolicyM).save({
            checkCode: 'test.hold',
            stage: 'pre-reserve',
            branchId: null,
            consequence: 'warn',
            enabled: true,
        });
        expect((await read(orderId)).allowed).toBe(true);
    });

    it('refuses an order outside the caller scope', async () => {
        const orderId = await seed();
        world.visibleBranch = 'branch-b';
        await expect(read(orderId)).rejects.toThrow('Order not found');
    });
});
