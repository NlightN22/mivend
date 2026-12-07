import { describe, expect, it } from 'vitest';
import { CheckRegistry } from '@mivend/plugin-checks';

import { CONTRACT_UNRESOLVED } from '../../order-data-checks';
import { OrderDataChecksRegistrar } from '../../order-data-checks.registrar';

describe('OrderDataChecksRegistrar', () => {
    const registry = new CheckRegistry();
    new OrderDataChecksRegistrar(registry, {} as never, {} as never, {} as never).onModuleInit();
    const check = registry.getCheck(CONTRACT_UNRESOLVED)!;

    it('runs the contract check at the send stage and holds there by default', () => {
        expect(check.stages).toContain('pre-send-to-erp');
        expect(registry.defaultConsequence(check, 'pre-send-to-erp')).toBe('hold');
        expect(registry.defaultConsequence(check, 'pre-reserve')).toBe('hold');
        expect(registry.defaultConsequence(check, 'checkout')).toBe('warn');
    });

    it('cannot be weakened at the send stage', () => {
        expect(
            registry.enforceHard(check, 'pre-send-to-erp', { consequence: 'warn', enabled: false }),
        ).toEqual({ consequence: 'hold', enabled: true });
    });
});
