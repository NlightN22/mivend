import { describe, expect, it } from 'vitest';

import { compositionOf } from '../../planning-model/plan-model-choice';
import { assertCompositionPolicy } from '../../planning-model/composition-policy';
import type { FrozenKpi } from '../../types';

describe('composition policy', () => {
    it('accepts the three policies and refuses any other word', () => {
        for (const policy of ['FIXED', 'DYNAMIC', 'HYBRID'])
            expect(assertCompositionPolicy(policy)).toBe(policy);
        expect(() => assertCompositionPolicy('fixed')).toThrow(/Unknown composition policy/);
    });

    it('freezes the model, its policy and the KPI definition versions', () => {
        const kpis = {
            sales: { definitionVersion: 3 },
            orders: { definitionVersion: 1 },
        } as unknown as Record<string, FrozenKpi>;
        expect(
            compositionOf(
                { kindCode: 'territory', id: 1, uuid: 'model-uuid', compositionPolicy: 'HYBRID' },
                kpis,
            ),
        ).toEqual({
            modelUuid: 'model-uuid',
            policy: 'HYBRID',
            kpiVersions: { sales: 3, orders: 1 },
        });
        expect(compositionOf(null, {})).toEqual({
            modelUuid: null,
            policy: 'FIXED',
            kpiVersions: {},
        });
    });
});
