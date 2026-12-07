import { describe, expect, it } from 'vitest';
import { CheckRegistry } from '@mivend/plugin-checks';

import { FREIGHT_TRADING_POINT } from '../../freight-trading-point.check';
import { FreightTradingPointRegistrar } from '../../freight-trading-point.registrar';

describe('FreightTradingPointRegistrar', () => {
    const registry = new CheckRegistry();
    new FreightTradingPointRegistrar(registry, {} as never, {} as never).onModuleInit();
    const check = registry.getCheck(FREIGHT_TRADING_POINT)!;

    it('runs at the send stage and holds there by default', () => {
        expect(check.stages).toContain('pre-send-to-erp');
        expect(registry.defaultConsequence(check, 'pre-send-to-erp')).toBe('hold');
    });

    it('cannot be weakened at the send stage', () => {
        expect(
            registry.enforceHard(check, 'pre-send-to-erp', { consequence: 'warn', enabled: false }),
        ).toEqual({ consequence: 'hold', enabled: true });
    });
});
