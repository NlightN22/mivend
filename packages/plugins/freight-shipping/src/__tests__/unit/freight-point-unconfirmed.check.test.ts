import { describe, expect, it, vi } from 'vitest';
import { CheckRegistry } from '@mivend/plugin-checks';

import {
    FREIGHT_POINT_UNCONFIRMED,
    evaluateFreightPointUnconfirmed,
    findUnconfirmedFreightPointId,
} from '../../freight-point-unconfirmed.check';
import { FreightPointUnconfirmedRegistrar } from '../../freight-point-unconfirmed.registrar';

const findByIds = vi.fn();
const findById = vi.fn();
const ctx = {} as never;
const find = (placedPointId: string | null, shippingMethodIds: string[] = ['1']) =>
    findUnconfirmedFreightPointId(
        {
            connection: { getRepository: () => ({ findByIds }) },
            tradingPoints: { findById },
        } as never,
        ctx,
        { placedPointId, shippingMethodIds },
    );

describe('findUnconfirmedFreightPointId', () => {
    it('returns the id of a customer-added point on a freight order', async () => {
        findByIds.mockResolvedValue([{ code: 'freight-delivery' }]);
        findById.mockResolvedValue({ customerOwned: true });
        expect(await find('9')).toBe('9');
    });

    it('is empty for an ERP-confirmed point, no point, a missing point and pickup', async () => {
        findByIds.mockResolvedValue([{ code: 'freight-delivery' }]);
        findById.mockResolvedValue({ customerOwned: false });
        expect(await find('9')).toBeNull();
        expect(await find(null)).toBeNull();
        findById.mockResolvedValue(null);
        expect(await find('9')).toBeNull();
        findByIds.mockResolvedValue([{ code: 'pickup' }]);
        findById.mockResolvedValue({ customerOwned: true });
        expect(await find('9')).toBeNull();
        expect(await find('9', [])).toBeNull();
    });
});

describe('evaluateFreightPointUnconfirmed', () => {
    it('carries the reason, the point and the placement date', () => {
        const placedAt = new Date('2026-12-01T10:00:00Z');
        expect(evaluateFreightPointUnconfirmed('9', placedAt)).toEqual([
            {
                severity: 'error',
                messageKey: 'delivery.freight-point-unconfirmed.waiting',
                facts: {
                    reason: 'trading-point-unconfirmed',
                    tradingPointId: '9',
                    placedAt: '2026-12-01T10:00:00.000Z',
                },
            },
        ]);
        expect(evaluateFreightPointUnconfirmed(null, placedAt)).toEqual([]);
    });
});

describe('FreightPointUnconfirmedRegistrar', () => {
    const registry = new CheckRegistry();
    new FreightPointUnconfirmedRegistrar(registry, {} as never, {} as never).onModuleInit();
    const check = registry.getCheck(FREIGHT_POINT_UNCONFIRMED)!;

    it('holds at the two gating stages, warns on edit and is not run at checkout', () => {
        expect(check.stages).toEqual(['pre-reserve', 'pre-send-to-erp', 'on-edit']);
        expect(registry.defaultConsequence(check, 'pre-reserve')).toBe('hold');
        expect(registry.defaultConsequence(check, 'pre-send-to-erp')).toBe('hold');
        expect(registry.defaultConsequence(check, 'on-edit')).toBe('warn');
    });

    it('cannot be weakened at the send stage', () => {
        expect(
            registry.enforceHard(check, 'pre-send-to-erp', { consequence: 'warn', enabled: false }),
        ).toEqual({ consequence: 'hold', enabled: true });
    });
});
