import { describe, expect, it } from 'vitest';

import { CheckRegistry } from '../../check-registry';
import type { CheckProvider } from '../../registry-types';

const hard: CheckProvider = {
    code: 'x.hard',
    subjectType: 'thing',
    stages: ['pre-reserve', 'on-edit'],
    description: 'd',
    hard: true,
    evaluate: () => [],
};

describe('CheckRegistry.enforceHard', () => {
    const registry = new CheckRegistry();

    it('raises a weak or disabled policy to hold at a gating stage', () => {
        expect(
            registry.enforceHard(hard, 'pre-reserve', { consequence: 'warn', enabled: false }),
        ).toEqual({ consequence: 'hold', enabled: true });
    });

    it('keeps a stronger consequence', () => {
        expect(
            registry.enforceHard(hard, 'pre-send-to-erp', { consequence: 'block', enabled: true })
                .consequence,
        ).toBe('block');
    });

    it('leaves the non-gating stages and non-hard checks alone', () => {
        const weak = { consequence: 'warn' as const, enabled: false };
        expect(registry.enforceHard(hard, 'on-edit', weak)).toEqual(weak);
        expect(registry.enforceHard({ ...hard, hard: false }, 'pre-reserve', weak)).toEqual(weak);
    });

    it('starts a hard check at hold even when it declares warn', () => {
        expect(
            registry.defaultConsequence({ ...hard, defaultConsequence: 'warn' }, 'pre-reserve'),
        ).toBe('hold');
    });
});
