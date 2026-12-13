import { describe, expect, it } from 'vitest';

import type { PopulationComponent } from '../../partner-population';
import { planBatch, planComponent, splitByCap } from '../../partner-population-plan';

const component = (over: Partial<PopulationComponent> & { key: number }): PopulationComponent => ({
    memberIds: [over.key],
    name: 'Partner',
    status: 'active',
    responsibleManagerId: null,
    reviews: [],
    ...over,
});

describe('partner population write plan', () => {
    it('carries name, status and responsible, sorts members and sets no review reason', () => {
        const plan = planComponent(
            component({
                key: 1,
                memberIds: [5, 1, 3],
                responsibleManagerId: '7',
                status: 'inactive',
            }),
        );
        expect(plan.counterpartyIds).toEqual([1, 3, 5]);
        expect(plan.partner).toEqual({
            name: 'Partner',
            status: 'inactive',
            reviewReason: null,
        });
        expect(plan.ownerAdministratorId).toBe('7');
    });

    it('flags only oversized components, not the informational reasons', () => {
        const informational = planComponent(
            component({ key: 1, reviews: [{ flag: 'head-missing', counterpartyId: 1 }] }),
        );
        const oversized = planComponent(
            component({ key: 2, reviews: [{ flag: 'oversized', counterpartyId: null }] }),
        );
        expect(informational.partner.reviewReason).toBeNull();
        expect(oversized.partner.reviewReason).toBe('oversized');
    });

    it('trims the name, caps it and falls back when it is blank', () => {
        expect(
            planComponent(component({ key: 1, name: `  ${'x'.repeat(300)}` })).partner.name,
        ).toHaveLength(200);
        expect(planComponent(component({ key: 9, name: '  ' })).partner.name).toBe('Partner 9');
    });

    it('takes components in key order and counts the rest', () => {
        const { batch, rest } = planBatch(
            [3, 1, 2].map(key => component({ key })),
            2,
        );
        expect(batch.map(c => c.key)).toEqual([1, 2]);
        expect(rest).toBe(1);
        expect(planBatch([], 5)).toEqual({ batch: [], rest: 0 });
    });
});

describe('structure cap split', () => {
    it('counts components above 1000 members as tooLarge and keeps the cap itself writable', () => {
        const members = (n: number): number[] => Array.from({ length: n }, (_, i) => i);
        const result = splitByCap([
            component({ key: 1, memberIds: members(1000) }),
            component({ key: 2, memberIds: members(1001) }),
            component({ key: 3 }),
        ]);
        expect(result.tooLarge).toBe(1);
        expect(result.fits.map(c => c.key)).toEqual([1, 3]);
    });
});
