import { describe, it, expect, vi, beforeEach } from 'vitest';
import { freightPointGuard, FOREIGN_POINT_MESSAGE } from '../../freight-point.guard';

const orderRepo = { findOne: vi.fn() };
const shippingRepo = { find: vi.fn() };
const connection = {
    getRepository: vi.fn((_c: unknown, entity: { name: string }) =>
        entity.name === 'ShippingLine' ? shippingRepo : orderRepo,
    ),
};
const tradingPoints = { findById: vi.fn(), getPreferredForCustomer: vi.fn() };
const counterparties = { getForCustomer: vi.fn() };
const partnerSites = { isSiteOfPartner: vi.fn() };
const injector = {
    get: (token: { name: string }) =>
        ({
            TransactionalConnection: connection,
            TradingPointService: tradingPoints,
            CounterpartyService: counterparties,
            PartnerSiteService: partnerSites,
        })[token.name],
};

const ctx = { activeUserId: 'user-1' };
const order = { id: 1, customerId: 'cust-1' };
const activePoint = { id: 9, isActive: true, customerStatus: 'active', counterpartyId: '5' };
const run = (from = 'AddingItems', to = 'ArrangingPayment'): unknown =>
    freightPointGuard.onTransitionStart?.(from as never, to as never, { ctx, order } as never);

describe('freightPointGuard', () => {
    beforeEach(() => {
        vi.resetAllMocks();
        connection.getRepository.mockImplementation((_c: unknown, entity: { name: string }) =>
            entity.name === 'ShippingLine' ? shippingRepo : orderRepo,
        );
        freightPointGuard.init?.(injector as never);
        shippingRepo.find.mockResolvedValue([{ shippingMethod: { code: 'freight-delivery' } }]);
        counterparties.getForCustomer.mockResolvedValue({ id: 5 });
        partnerSites.isSiteOfPartner.mockResolvedValue(false);
    });

    it('lets a courier order through when its point belongs to the order client', async () => {
        orderRepo.findOne.mockResolvedValue({ customFields: { tradingPointId: '9' } });
        tradingPoints.findById.mockResolvedValue(activePoint);
        expect(await run('Draft')).toBeUndefined();
    });

    it('does not refuse a courier order with no point or an unusable one: the check holds it', async () => {
        orderRepo.findOne.mockResolvedValue({ customFields: {} });
        expect(await run('Draft')).toBeUndefined();
        expect(await run('ArrangingPayment', 'PaymentSettled')).toBeUndefined();
        orderRepo.findOne.mockResolvedValue({ customFields: { tradingPointId: '9' } });
        tradingPoints.findById.mockResolvedValue({ ...activePoint, isActive: false });
        expect(await run('Draft')).toBeUndefined();
    });

    it('lets a courier order through when its point is a site of another counterparty of the same partner', async () => {
        orderRepo.findOne.mockResolvedValue({ customFields: { tradingPointId: '9' } });
        tradingPoints.findById.mockResolvedValue({ ...activePoint, counterpartyId: '6' });
        partnerSites.isSiteOfPartner.mockResolvedValue(true);
        expect(await run('Draft')).toBeUndefined();
        expect(await run('ArrangingPayment', 'PaymentAuthorized')).toBeUndefined();
        expect(partnerSites.isSiteOfPartner).toHaveBeenCalledWith(ctx, 5, 9);
    });

    it('refuses a point of another partner at placement and again on payment', async () => {
        orderRepo.findOne.mockResolvedValue({ customFields: { tradingPointId: '9' } });
        tradingPoints.findById.mockResolvedValue({ ...activePoint, counterpartyId: '6' });
        expect(await run('Draft')).toBe(FOREIGN_POINT_MESSAGE);
        expect(await run('ArrangingPayment', 'PaymentAuthorized')).toBe(FOREIGN_POINT_MESSAGE);
    });

    it('does not touch a pickup order or a transition that is not the placement', async () => {
        shippingRepo.find.mockResolvedValue([{ shippingMethod: { code: 'pickup' } }]);
        expect(await run()).toBeUndefined();
        shippingRepo.find.mockResolvedValue([{ shippingMethod: { code: 'freight-delivery' } }]);
        expect(await run('PaymentSettled', 'Shipped')).toBeUndefined();
        expect(await run('ArrangingPayment', 'AddingItems')).toBeUndefined();
        expect(await run('PaymentSettled', 'ArrangingPayment')).toBeUndefined();
    });
});
