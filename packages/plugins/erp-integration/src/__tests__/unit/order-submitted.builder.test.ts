import { testOrderStatusDictionary } from '@mivend/plugin-erp-order';
import { describe, expect, it, vi } from 'vitest';
import type { RequestContext } from '@vendure/core';

const ctx = {} as RequestContext;

import { CREDIT_SKIP_REASON } from '@mivend/plugin-external-approvals';
import { PAYMENT_SKIP_REASON } from '../../order-checks/payment-send-hold';
import { APPROVAL_SKIP_REASON } from '../../order-checks/approval-send-hold';
import { HELD_SKIP_REASON } from '../../order-checks/order-send-hold.service';
import { OrderReservationSource } from '../../order-reservation-source';
import { linePrices, OrderSubmittedBuilder } from '../../order-submitted.builder';
import type { OutboundBuildResult } from '../../outbound-gateway';
import { ORDER_EVENTS_SCHEMA } from '../../schemas/order-events.schema';

interface TestLine {
    id: string;
    quantity: number;
    proratedLinePriceWithTax?: number;
    proratedLinePrice?: number;
    linePriceWithTax?: number;
    taxRate?: number;
    productVariant: {
        productId?: string | null;
        customFields?: { defaultSalesUnitId?: string | null; unitRatioToBase?: number | null };
    } | null;
}

function makeOrder(
    lines: TestLine[],
    customFields: {
        selectedContractId: string | null;
        erpStatus?: string | null;
        uuid?: string;
        tradingPointId?: string;
        deliveryAddress?: string;
        branchId?: string;
    } = {
        selectedContractId: 'contract-1',
    },
    shippingCode = 'pickup',
): {
    id: string;
    customerId: string;
    totalWithTax: number;
    shippingWithTax: number;
    currencyCode: string;
    customFields: {
        selectedContractId: string | null;
        erpStatus?: string | null;
        uuid: string;
        tradingPointId?: string;
        deliveryAddress?: string;
        branchId?: string;
    };
    shippingLines: Array<{ shippingMethod: { code: string } }>;
    lines: TestLine[];
} {
    return {
        id: 'order-1',
        customerId: 'cust-1',
        totalWithTax: 10000,
        shippingWithTax: 0,
        currencyCode: 'RUB',
        customFields: { uuid: 'order-uuid-1', ...customFields },
        shippingLines: [{ shippingMethod: { code: shippingCode } }],
        lines,
    };
}

function makeBuilder(options: {
    order: ReturnType<typeof makeOrder> | null;
    reservations: Array<{
        orderLineId: string;
        stockLocationId: string;
        status: string;
        expiresAt: Date;
        quantity?: number;
    }>;
    branchLocationIds?: string[];
    warehouseErpIdByLocationId: Record<string, string>;
    productExternalIds: Record<string, string>;
    counterparty: { erpId: string } | null;
    priceType: { externalId: string | null } | null;
    contract?: { erpId: string; organizationId: string } | null;
    packagesOnly?: boolean;
    floorBlocked?: boolean;
    discountBlocked?: boolean;
    paymentBlocked?: boolean;
    creditBlocked?: boolean;
    holdCodes?: string[];
    priorOutboxEntries?: Array<{ payload: { orderId?: string }; status: string }>;
    linesWithoutIdentity?: string[];
    tradingPoint?: {
        erpId: string;
        address: string;
        customerOwned: boolean;
        isActive?: boolean;
        customerStatus?: string;
    } | null;
}): OrderSubmittedBuilder {
    const query = vi.fn(async (sql: string) =>
        sql.includes('stock_location')
            ? Object.entries(options.warehouseErpIdByLocationId).map(([id, warehouseErpId]) => ({
                  id,
                  warehouseErpId,
              }))
            : Object.entries(options.productExternalIds).map(([id, externalId]) => ({
                  id,
                  externalId,
              })),
    );
    const orderRepo = { findOne: vi.fn().mockResolvedValue(options.order), query };
    const connection = { getRepository: vi.fn(() => orderRepo) };
    const counterpartyService = { getForCustomer: vi.fn().mockResolvedValue(options.counterparty) };
    const contractService = {
        resolveOrderContract: vi
            .fn()
            .mockResolvedValue(
                options.contract === undefined
                    ? { erpId: 'contract-1', organizationId: 'org-erp-1' }
                    : options.contract,
            ),
    };
    const customerPricingService = {
        getCustomerPriceType: vi.fn().mockResolvedValue(options.priceType),
    };
    const reservationService = {
        findForOrder: vi.fn().mockResolvedValue(
            options.reservations.map(r => ({
                ...r,
                quantity:
                    r.quantity ??
                    options.order?.lines.find(l => l.id === r.orderLineId)?.quantity ??
                    0,
            })),
        ),
    };
    const reservationSource = new OrderReservationSource(
        connection as never,
        reservationService as never,
        {
            findBranchStockLocationIds: vi.fn(async () => options.branchLocationIds ?? []),
        } as never,
        { defaultReservationDays: () => 3 } as never,
    );
    const priorEntries = options.priorOutboxEntries ?? [];
    const outboundGateway = {
        hasActiveEntry: vi.fn(async (_ctx: unknown, _eventType: string, orderId: string) =>
            priorEntries.some(
                entry =>
                    entry.payload.orderId === orderId &&
                    (entry.status === 'pending' || entry.status === 'published'),
            ),
        ),
    };

    return new OrderSubmittedBuilder(
        connection as never,
        counterpartyService as never,
        contractService as never,
        customerPricingService as never,
        reservationSource,
        outboundGateway as never,
        { isPackagesOnly: vi.fn(async () => options.packagesOnly === true) } as never,
        identityService(options.linesWithoutIdentity ?? []) as never,
        { dictionary: async () => testOrderStatusDictionary() } as never,
        {
            findById: vi
                .fn()
                .mockResolvedValue(
                    options.tradingPoint
                        ? { isActive: true, customerStatus: 'active', ...options.tradingPoint }
                        : null,
                ),
        } as never,
        {
            holds: vi.fn().mockResolvedValue({
                codes: new Set(
                    [
                        options.floorBlocked && 'order.price-approval',
                        options.discountBlocked && 'order.discount-approval',
                        options.creditBlocked && 'order.credit-approval',
                        options.paymentBlocked && 'order.prepayment-unpaid',
                        ...(options.holdCodes ?? []),
                    ].filter(Boolean),
                ),
                failed: false,
            }),
        } as never,
    );
}

const reservation = (
    orderLineId: string,
    stockLocationId: string,
    expiresAt = '2026-10-09T10:00:00.000Z',
): { orderLineId: string; stockLocationId: string; status: string; expiresAt: Date } => ({
    orderLineId,
    stockLocationId,
    status: 'active',
    expiresAt: new Date(expiresAt),
});

// Line uuids come from plugin-order-identity in one batched read (#221).
const identityService = (missing: string[]): unknown => ({
    uuidsByLineId: vi.fn(
        async (_ctx: RequestContext, ids: string[]) =>
            new Map(ids.filter(id => !missing.includes(id)).map(id => [id, `${id}-uuid`])),
    ),
});

const build = (builder: OrderSubmittedBuilder): Promise<OutboundBuildResult> =>
    builder.build(ctx, 'order-1', 'ORD-001');

// warehouseId comes from plugin-reservation's Reservation entity (mivend#85); the two customField
// reads go through raw SQL on the ctx, mocked by table name.

describe('OrderSubmittedBuilder', () => {
    const packLine = (): TestLine => ({
        id: 'line-1',
        quantity: 9,
        productVariant: {
            productId: 'v-1',
            customFields: { defaultSalesUnitId: 'unit-pack', unitRatioToBase: 0.9 },
        },
    });
    const buildPackOrder = (packagesOnly: boolean): Promise<OutboundBuildResult> =>
        build(
            makeBuilder({
                order: makeOrder([packLine()]),
                reservations: [
                    {
                        orderLineId: 'line-1',
                        stockLocationId: 'location-1',
                        status: 'active',
                        expiresAt: new Date('2026-10-09T10:00:00.000Z'),
                    },
                ],
                warehouseErpIdByLocationId: { 'location-1': 'wh-1' },
                productExternalIds: { 'v-1': 'product-1' },
                counterparty: { erpId: 'counterparty-1' },
                priceType: null,
                packagesOnly,
            }),
        );

    it('sends unitId and the quantity in the sales unit when the branch is packages-only', async () => {
        const result = await buildPackOrder(true);
        expect(result).toMatchObject({
            kind: 'send',
            events: [{ payload: { lines: [{ unitId: 'unit-pack', quantity: 10 }] } }],
        });
    });

    it('sends base quantity with no unitId when the quantity is not whole packs', async () => {
        const line: TestLine = { ...packLine(), quantity: 1 };
        const result = await build(
            makeBuilder({
                order: makeOrder([line]),
                reservations: [reservation('line-1', 'location-1')],
                warehouseErpIdByLocationId: { 'location-1': 'wh-1' },
                productExternalIds: { 'v-1': 'product-1' },
                counterparty: { erpId: 'counterparty-1' },
                priceType: null,
                packagesOnly: true,
            }),
        );
        const sent = (
            result as unknown as {
                events: Array<{ payload: { lines: Array<Record<string, unknown>> } }>;
            }
        ).events[0].payload.lines[0];
        expect(sent.quantity).toBe(1);
        expect(sent).not.toHaveProperty('unitId');
    });

    it('sends base quantity with no unitId when the branch sells by the piece', async () => {
        const result = await buildPackOrder(false);
        const line = (
            result as unknown as {
                events: Array<{ payload: { lines: Array<Record<string, unknown>> } }>;
            }
        ).events[0].payload.lines[0];
        expect(line.quantity).toBe(9);
        expect(line).not.toHaveProperty('unitId');
    });

    it('skips the whole order when no Counterparty resolves for the customer', async () => {
        const order = makeOrder([{ id: 'line-1', quantity: 1, productVariant: null }]);
        const builder = makeBuilder({
            order,
            reservations: [],
            warehouseErpIdByLocationId: {},
            productExternalIds: {},
            counterparty: null,
            priceType: null,
        });

        const result = await build(builder);

        expect(result).toEqual({
            kind: 'skip',
            reason: expect.stringContaining('no Counterparty'),
        });
    });

    it('skips the whole order when no active contract can register it', async () => {
        const line: TestLine = { id: 'line-1', quantity: 1, productVariant: { productId: 'v-1' } };
        const builder = makeBuilder({
            order: makeOrder([line]),
            reservations: [
                {
                    orderLineId: 'line-1',
                    stockLocationId: 'location-1',
                    status: 'active',
                    expiresAt: new Date('2026-10-09T10:00:00.000Z'),
                },
            ],
            warehouseErpIdByLocationId: { 'location-1': 'wh-1' },
            productExternalIds: { 'v-1': 'product-1' },
            counterparty: { erpId: 'counterparty-1' },
            priceType: null,
            contract: null,
        });

        expect(await build(builder)).toEqual({
            kind: 'skip',
            reason: expect.stringContaining('no active contract'),
        });
    });

    it('reports the hold, not the free-text skip, when a hold finding and a missing counterparty coincide', async () => {
        const builder = makeBuilder({
            order: makeOrder([{ id: 'line-1', quantity: 1, productVariant: null }]),
            reservations: [],
            warehouseErpIdByLocationId: {},
            productExternalIds: {},
            counterparty: null,
            priceType: null,
            holdCodes: ['delivery.freight-trading-point'],
        });

        expect(await build(builder)).toEqual({ kind: 'skip', reason: HELD_SKIP_REASON });
    });

    it('skips the whole order, naming the line, when a line has no identity uuid', async () => {
        const result = await build(
            makeBuilder({
                order: makeOrder([packLine()]),
                reservations: [reservation('line-1', 'location-1')],
                warehouseErpIdByLocationId: { 'location-1': 'wh-1' },
                productExternalIds: { 'v-1': 'product-1' },
                counterparty: { erpId: 'counterparty-1' },
                priceType: null,
                linesWithoutIdentity: ['line-1'],
            }),
        );

        expect(result).toEqual({
            kind: 'skip',
            reason: expect.stringContaining('lineUuid=undefined'),
        });
    });

    it('sends a line without a reservation row with its full ordered quantity', async () => {
        const builder = makeBuilder({
            order: makeOrder([
                { id: 'line-1', quantity: 2, productVariant: { productId: 'variant-product-1' } },
                { id: 'line-2', quantity: 7, productVariant: { productId: 'variant-product-2' } },
            ]),
            reservations: [reservation('line-1', 'location-1')],
            warehouseErpIdByLocationId: { 'location-1': 'wh-1' },
            productExternalIds: {
                'variant-product-1': 'product-1',
                'variant-product-2': 'product-2',
            },
            counterparty: { erpId: 'counterparty-1' },
            priceType: null,
        });

        const result = (await build(builder)) as Extract<OutboundBuildResult, { kind: 'send' }>;

        const payload = result.events[0].payload as {
            warehouseId: string;
            lines: Array<{ productId: string; quantity: number }>;
        };
        expect(payload.warehouseId).toBe('wh-1');
        expect(payload.lines.map(l => [l.productId, l.quantity])).toEqual([
            ['product-1', 2],
            ['product-2', 7],
        ]);
    });

    it('picks the warehouse by reserved quantity, not by ordered quantity', async () => {
        const builder = makeBuilder({
            order: makeOrder([
                { id: 'line-1', quantity: 10, productVariant: { productId: 'variant-1' } },
                { id: 'line-2', quantity: 4, productVariant: { productId: 'variant-2' } },
            ]),
            reservations: [
                { ...reservation('line-1', 'location-A'), quantity: 1 },
                reservation('line-2', 'location-B'),
            ],
            warehouseErpIdByLocationId: { 'location-A': 'wh-A', 'location-B': 'wh-B' },
            productExternalIds: { 'variant-1': 'product-1', 'variant-2': 'product-2' },
            counterparty: { erpId: 'counterparty-1' },
            priceType: null,
        });

        const result = (await build(builder)) as Extract<OutboundBuildResult, { kind: 'send' }>;

        expect((result.events[0].payload as { warehouseId: string }).warehouseId).toBe('wh-B');
    });

    it('builds a send result when every line resolves', async () => {
        const line: TestLine = {
            id: 'line-1',
            quantity: 2,
            proratedLinePriceWithTax: 9000,
            proratedLinePrice: 7500,
            linePriceWithTax: 10000,
            taxRate: 20,
            productVariant: { productId: 'variant-product-1' },
        };
        const builder = makeBuilder({
            order: { ...makeOrder([line]), totalWithTax: 9000, shippingWithTax: 0 },
            reservations: [
                {
                    orderLineId: 'line-1',
                    stockLocationId: 'location-1',
                    status: 'active',
                    expiresAt: new Date('2026-10-09T10:00:00.000Z'),
                },
            ],
            warehouseErpIdByLocationId: { 'location-1': 'wh-1' },
            productExternalIds: { 'variant-product-1': 'product-1' },
            counterparty: { erpId: 'counterparty-1' },
            priceType: { externalId: 'price-type-wholesale' },
        });

        const result = await build(builder);

        expect(result.kind).toBe('send');
        const payload = (result as Extract<OutboundBuildResult, { kind: 'send' }>).events[0]
            .payload as {
            organizationId: string;
            contractId: string;
            warehouseId: string;
            customerId: string;
            orderUuid: string;
            orderNumber: string;
            lines: unknown[];
        };
        expect(payload).toMatchObject({
            organizationId: 'org-erp-1',
            contractId: 'contract-1',
            warehouseId: 'wh-1',
            customerId: 'counterparty-1',
            orderUuid: 'order-uuid-1',
            orderNumber: 'ORD-001',
        });
        expect(payload.lines).toEqual([
            {
                productId: 'product-1',
                quantity: 2,
                priceTypeId: 'price-type-wholesale',
                lineUuid: 'line-1-uuid',
                lineAmountWithTax: 9000,
                unitPriceWithTax: 4500,
                taxRatePercent: 20,
                lineTaxAmount: 1500,
                lineDiscountAmountWithTax: 1000,
            },
        ]);
        expect(payload).toMatchObject({ shippingWithTax: 0, totalWithTax: 9000 });
    });

    it('ignores a released/expired reservation: it falls back like an unreserved order', async () => {
        const builder = makeBuilder({
            order: makeOrder(
                [{ id: 'line-1', quantity: 2, productVariant: { productId: 'variant-1' } }],
                { selectedContractId: 'contract-1', branchId: 'branch-a' },
            ),
            reservations: [{ ...reservation('line-1', 'location-1'), status: 'released' }],
            branchLocationIds: ['location-2'],
            warehouseErpIdByLocationId: { 'location-1': 'wh-1', 'location-2': 'wh-2' },
            productExternalIds: { 'variant-1': 'product-1' },
            counterparty: { erpId: 'counterparty-1' },
            priceType: null,
        });

        const result = (await build(builder)) as Extract<OutboundBuildResult, { kind: 'send' }>;

        expect((result.events[0].payload as { warehouseId: string }).warehouseId).toBe('wh-2');
    });

    it('sends ONE payload per order in the warehouse holding the most quantity', async () => {
        const lines: TestLine[] = [
            { id: 'line-1', quantity: 1, productVariant: { productId: 'variant-1' } },
            { id: 'line-2', quantity: 3, productVariant: { productId: 'variant-2' } },
            { id: 'line-3', quantity: 1, productVariant: { productId: 'variant-3' } },
        ];
        const builder = makeBuilder({
            order: makeOrder(lines),
            reservations: [
                reservation('line-1', 'location-A', '2026-10-09T12:00:00.000Z'),
                reservation('line-2', 'location-B', '2026-10-09T10:00:00.000Z'),
                reservation('line-3', 'location-A', '2026-10-09T11:00:00.000Z'),
            ],
            warehouseErpIdByLocationId: { 'location-A': 'wh-A', 'location-B': 'wh-B' },
            productExternalIds: {
                'variant-1': 'product-1',
                'variant-2': 'product-2',
                'variant-3': 'product-3',
            },
            counterparty: { erpId: 'counterparty-1' },
            priceType: null,
        });

        const result = await build(builder);

        expect(result.kind).toBe('send');
        const events = (result as Extract<OutboundBuildResult, { kind: 'send' }>).events;
        expect(events).toHaveLength(1);
        const payload = events[0].payload as {
            warehouseId: string;
            lines: unknown[];
            type: string;
            reserveUntil: string;
            eventId: string;
        };
        expect(payload).toMatchObject({
            warehouseId: 'wh-B',
            type: 'confirmed',
            reserveUntil: '2026-10-09T10:00:00.000Z',
        });
        expect(payload.lines).toHaveLength(3);
        expect(events[0].eventId).toBe(payload.eventId);
    });

    it('breaks a quantity tie by the lowest warehouse id', async () => {
        const lines: TestLine[] = [
            { id: 'line-1', quantity: 2, productVariant: { productId: 'variant-1' } },
            { id: 'line-2', quantity: 2, productVariant: { productId: 'variant-2' } },
        ];
        const builder = makeBuilder({
            order: makeOrder(lines),
            reservations: [
                reservation('line-1', 'location-B'),
                reservation('line-2', 'location-A'),
            ],
            warehouseErpIdByLocationId: { 'location-A': 'wh-A', 'location-B': 'wh-B' },
            productExternalIds: { 'variant-1': 'product-1', 'variant-2': 'product-2' },
            counterparty: { erpId: 'counterparty-1' },
            priceType: null,
        });

        const result = await build(builder);

        const events = (result as Extract<OutboundBuildResult, { kind: 'send' }>).events;
        expect((events[0].payload as { warehouseId: string }).warehouseId).toBe('wh-A');
    });

    it('produces a payload that validates against the confirmed branch of the union schema', async () => {
        const builder = makeBuilder({
            order: makeOrder([
                { id: 'line-1', quantity: 2, productVariant: { productId: 'variant-1' } },
            ]),
            reservations: [reservation('line-1', 'location-A')],
            warehouseErpIdByLocationId: { 'location-A': 'wh-A' },
            productExternalIds: { 'variant-1': 'product-1' },
            counterparty: { erpId: 'counterparty-1' },
            priceType: null,
        });

        const result = (await build(builder)) as Extract<OutboundBuildResult, { kind: 'send' }>;
        const payload = result.events[0].payload;
        const [confirmed] = ORDER_EVENTS_SCHEMA.oneOf;

        expect(confirmed.required.filter(key => payload[key] === undefined)).toEqual([]);
        expect(payload.type).toBe(confirmed.properties.type.const);
        expect(Number.isNaN(Date.parse(String(payload.reserveUntil)))).toBe(false);
    });

    it('skips a re-confirm (or release/expiry then reconfirm) of an already-queued order — issue #199', async () => {
        const line: TestLine = {
            id: 'line-1',
            quantity: 2,
            productVariant: { productId: 'variant-product-1' },
        };
        const builder = makeBuilder({
            order: makeOrder([line]),
            reservations: [
                {
                    orderLineId: 'line-1',
                    stockLocationId: 'location-1',
                    status: 'active',
                    expiresAt: new Date('2026-10-09T10:00:00.000Z'),
                },
            ],
            warehouseErpIdByLocationId: { 'location-1': 'wh-1' },
            productExternalIds: { 'variant-product-1': 'product-1' },
            counterparty: { erpId: 'counterparty-1' },
            priceType: { externalId: 'price-type-wholesale' },
            priorOutboxEntries: [{ payload: { orderId: 'order-1' }, status: 'published' }],
        });

        const result = await build(builder);

        expect(result).toEqual({
            kind: 'skip',
            reason: expect.stringContaining('already submitted'),
        });
    });

    it.each(['AWAITING_APPROVAL', 'NEEDS_MANAGER_DECISION'])(
        'skips an order whose approval state is %s with the approval reason',
        async approvalState => {
            const line: TestLine = {
                id: 'line-1',
                quantity: 2,
                productVariant: { productId: 'variant-product-1' },
            };
            const order = makeOrder([line]);
            Object.assign(order.customFields, { approvalState });
            const builder = makeBuilder({
                order,
                reservations: [
                    {
                        orderLineId: 'line-1',
                        stockLocationId: 'location-1',
                        status: 'active',
                        expiresAt: new Date('2026-10-09T10:00:00.000Z'),
                    },
                ],
                warehouseErpIdByLocationId: { 'location-1': 'wh-1' },
                productExternalIds: { 'variant-product-1': 'product-1' },
                counterparty: { erpId: 'counterparty-1' },
                priceType: { externalId: 'price-type-wholesale' },
            });

            expect(await build(builder)).toEqual({ kind: 'skip', reason: APPROVAL_SKIP_REASON });
        },
    );

    it('skips an order the price approval check holds even though its approval state is not blocking', async () => {
        const line: TestLine = {
            id: 'line-1',
            quantity: 2,
            productVariant: { productId: 'variant-product-1' },
        };
        const builder = makeBuilder({
            order: makeOrder([line]),
            reservations: [
                {
                    orderLineId: 'line-1',
                    stockLocationId: 'location-1',
                    status: 'active',
                    expiresAt: new Date('2026-10-09T10:00:00.000Z'),
                },
            ],
            warehouseErpIdByLocationId: { 'location-1': 'wh-1' },
            productExternalIds: { 'variant-product-1': 'product-1' },
            counterparty: { erpId: 'counterparty-1' },
            priceType: { externalId: 'price-type-wholesale' },
            floorBlocked: true,
        });

        expect(await build(builder)).toEqual({ kind: 'skip', reason: APPROVAL_SKIP_REASON });
    });

    it('skips an order the discount approval check holds even though its approval state is not blocking', async () => {
        const line: TestLine = {
            id: 'line-1',
            quantity: 2,
            productVariant: { productId: 'variant-product-1' },
        };
        const builder = makeBuilder({
            order: makeOrder([line]),
            reservations: [
                {
                    orderLineId: 'line-1',
                    stockLocationId: 'location-1',
                    status: 'active',
                    expiresAt: new Date('2026-10-09T10:00:00.000Z'),
                },
            ],
            warehouseErpIdByLocationId: { 'location-1': 'wh-1' },
            productExternalIds: { 'variant-product-1': 'product-1' },
            counterparty: { erpId: 'counterparty-1' },
            priceType: { externalId: 'price-type-wholesale' },
            discountBlocked: true,
        });

        expect(await build(builder)).toEqual({ kind: 'skip', reason: APPROVAL_SKIP_REASON });
    });

    it('skips an unpaid prepayment order with the payment reason', async () => {
        const line: TestLine = {
            id: 'line-1',
            quantity: 2,
            productVariant: { productId: 'variant-product-1' },
        };
        const builder = makeBuilder({
            order: makeOrder([line]),
            reservations: [
                {
                    orderLineId: 'line-1',
                    stockLocationId: 'location-1',
                    status: 'active',
                    expiresAt: new Date('2026-10-09T10:00:00.000Z'),
                },
            ],
            warehouseErpIdByLocationId: { 'location-1': 'wh-1' },
            productExternalIds: { 'variant-product-1': 'product-1' },
            counterparty: { erpId: 'counterparty-1' },
            priceType: { externalId: 'price-type-wholesale' },
            paymentBlocked: true,
        });

        expect(await build(builder)).toEqual({ kind: 'skip', reason: PAYMENT_SKIP_REASON });
    });

    it('skips an order over the live credit limit with the credit reason', async () => {
        const line: TestLine = {
            id: 'line-1',
            quantity: 2,
            productVariant: { productId: 'variant-product-1' },
        };
        const builder = makeBuilder({
            order: makeOrder([line]),
            reservations: [
                {
                    orderLineId: 'line-1',
                    stockLocationId: 'location-1',
                    status: 'active',
                    expiresAt: new Date('2026-10-09T10:00:00.000Z'),
                },
            ],
            warehouseErpIdByLocationId: { 'location-1': 'wh-1' },
            productExternalIds: { 'variant-product-1': 'product-1' },
            counterparty: { erpId: 'counterparty-1' },
            priceType: { externalId: 'price-type-wholesale' },
            creditBlocked: true,
        });

        expect(await build(builder)).toEqual({ kind: 'skip', reason: CREDIT_SKIP_REASON });
    });

    it('allows a re-submit once the ERP rejected the previous submission (decision 5)', async () => {
        const line: TestLine = {
            id: 'line-1',
            quantity: 2,
            productVariant: { productId: 'variant-product-1' },
        };
        const builder = makeBuilder({
            order: makeOrder([line], { selectedContractId: 'contract-1', erpStatus: 'REJECTED' }),
            reservations: [
                {
                    orderLineId: 'line-1',
                    stockLocationId: 'location-1',
                    status: 'active',
                    expiresAt: new Date('2026-10-09T10:00:00.000Z'),
                },
            ],
            warehouseErpIdByLocationId: { 'location-1': 'wh-1' },
            productExternalIds: { 'variant-product-1': 'product-1' },
            counterparty: { erpId: 'counterparty-1' },
            priceType: { externalId: 'price-type-wholesale' },
            priorOutboxEntries: [{ payload: { orderId: 'order-1' }, status: 'published' }],
        });

        const result = await build(builder);

        expect(result.kind).toBe('send');
    });

    it('does not block on a prior skipped entry for the same order', async () => {
        const line: TestLine = {
            id: 'line-1',
            quantity: 2,
            productVariant: { productId: 'variant-product-1' },
        };
        const builder = makeBuilder({
            order: makeOrder([line]),
            reservations: [
                {
                    orderLineId: 'line-1',
                    stockLocationId: 'location-1',
                    status: 'active',
                    expiresAt: new Date('2026-10-09T10:00:00.000Z'),
                },
            ],
            warehouseErpIdByLocationId: { 'location-1': 'wh-1' },
            productExternalIds: { 'variant-product-1': 'product-1' },
            counterparty: { erpId: 'counterparty-1' },
            priceType: { externalId: 'price-type-wholesale' },
            priorOutboxEntries: [{ payload: { orderId: 'order-1' }, status: 'skipped' }],
        });

        const result = await build(builder);

        expect(result.kind).toBe('send');
    });

    it('an order with no reservation row is sent from the first branch warehouse, held for the default reservation days', async () => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-10-01T00:00:00.000Z'));
        try {
            const builder = makeBuilder({
                order: makeOrder(
                    [{ id: 'line-1', quantity: 1, productVariant: { productId: 'variant-1' } }],
                    { selectedContractId: 'contract-1', branchId: 'branch-a' },
                ),
                reservations: [],
                branchLocationIds: ['location-1', 'location-2'],
                warehouseErpIdByLocationId: { 'location-1': 'wh-1', 'location-2': 'wh-2' },
                productExternalIds: { 'variant-1': 'product-1' },
                counterparty: { erpId: 'counterparty-1' },
                priceType: null,
            });

            const result = (await build(builder)) as Extract<OutboundBuildResult, { kind: 'send' }>;

            expect(result.events[0].payload).toMatchObject({
                warehouseId: 'wh-1',
                reserveUntil: '2026-10-04T00:00:00.000Z',
            });
        } finally {
            vi.useRealTimers();
        }
    });

    it('skips with a reason when an unreserved order has no warehouse to fall back to', async () => {
        const builder = makeBuilder({
            order: makeOrder([
                { id: 'line-1', quantity: 1, productVariant: { productId: 'variant-1' } },
            ]),
            reservations: [],
            warehouseErpIdByLocationId: {},
            productExternalIds: { 'variant-1': 'product-1' },
            counterparty: { erpId: 'counterparty-1' },
            priceType: null,
        });

        expect(await build(builder)).toEqual({
            kind: 'skip',
            reason: 'order has no warehouse for the ERP',
        });
    });

    it('skips an order that cannot be found', async () => {
        const builder = makeBuilder({
            order: null,
            reservations: [],
            warehouseErpIdByLocationId: {},
            productExternalIds: {},
            counterparty: { erpId: 'counterparty-1' },
            priceType: null,
        });

        expect(await build(builder)).toEqual({
            kind: 'skip',
            reason: expect.stringContaining('not found'),
        });
    });

    describe('delivery fields', () => {
        const buildDeliveryResult = async (
            shippingCode: string,
            tradingPoint: { erpId: string; address: string; customerOwned: boolean } | null,
            orderPoint: { tradingPointId?: string; deliveryAddress?: string } = {
                tradingPointId: 'tp-1',
                deliveryAddress: 'Street 1',
            },
        ): ReturnType<typeof build> => {
            return build(
                makeBuilder({
                    order: makeOrder(
                        [packLine()],
                        {
                            selectedContractId: 'contract-1',
                            ...orderPoint,
                        },
                        shippingCode,
                    ),
                    reservations: [reservation('line-1', 'location-1')],
                    warehouseErpIdByLocationId: { 'location-1': 'wh-1' },
                    productExternalIds: { 'v-1': 'product-1' },
                    counterparty: { erpId: 'counterparty-1' },
                    priceType: null,
                    tradingPoint,
                }),
            );
        };
        const buildDelivery = async (
            ...args: Parameters<typeof buildDeliveryResult>
        ): Promise<Record<string, unknown>> => {
            const result = await buildDeliveryResult(...args);
            if (result.kind !== 'send') throw new Error('expected send');
            return result.events[0].payload;
        };
        const point = { erpId: 'pos-1', address: 'Edited Street 9', customerOwned: false };

        it('sends the ERP point id and the address text for a delivery to an ERP-known point', async () => {
            const payload = await buildDelivery('freight-delivery', point);
            expect(payload.pointOfSaleId).toBe('pos-1');
            expect(payload.deliveryAddress).toBe('Street 1');
        });

        it('sends the address snapshotted at checkout, not the point current address', async () => {
            const payload = await buildDelivery('freight-delivery', point);
            expect(payload.deliveryAddress).toBe('Street 1');
        });

        it('skips a courier order to a customer-added point (backstop of the held finding), never sending it as pickup', async () => {
            const result = await buildDeliveryResult('freight-delivery', {
                ...point,
                customerOwned: true,
            });
            expect(result).toEqual({
                kind: 'skip',
                reason: 'courier delivery without a trading point',
            });
        });

        it.each([{ isActive: false }, { customerStatus: 'hidden' }])(
            'skips a courier order whose point is unusable (%j)',
            async unusable => {
                const result = await buildDeliveryResult('freight-delivery', {
                    ...point,
                    ...unusable,
                });
                expect(result).toEqual({
                    kind: 'skip',
                    reason: 'courier delivery without a trading point',
                });
            },
        );

        it('sends neither field for pickup', async () => {
            const payload = await buildDelivery('pickup', point);
            expect(payload).not.toHaveProperty('pointOfSaleId');
            expect(payload).not.toHaveProperty('deliveryAddress');
        });

        it('skips a courier order with no chosen point instead of sending it as pickup', async () => {
            const result = await buildDeliveryResult('freight-delivery', point, {});
            expect(result).toEqual({
                kind: 'skip',
                reason: expect.stringContaining('trading point'),
            });
        });

        it('skips a courier order whose point is unknown instead of sending it as pickup', async () => {
            const result = await buildDeliveryResult('freight-delivery', null);
            expect(result.kind).toBe('skip');
        });
    });
});

describe('linePrices', () => {
    const line = (amount: number, net: number, list: number, rate = 20): never =>
        ({
            proratedLinePriceWithTax: amount,
            proratedLinePrice: net,
            linePriceWithTax: list,
            taxRate: rate,
        }) as never;

    it('keeps the line amounts of an order discount spread over two lines summing to the total', () => {
        const a = linePrices(line(3333, 2778, 3500), 3);
        const b = linePrices(line(6667, 5556, 7000), 7);
        expect((a.lineAmountWithTax ?? 0) + (b.lineAmountWithTax ?? 0)).toBe(10000);
        expect(a).toMatchObject({ lineTaxAmount: 555, lineDiscountAmountWithTax: 167 });
        expect(b.unitPriceWithTax).toBe(952);
    });

    it('prices a pack line per pack and never reports a negative discount', () => {
        expect(linePrices(line(1000, 833, 900), 4)).toMatchObject({
            unitPriceWithTax: 250,
            lineDiscountAmountWithTax: 0,
        });
    });
});
