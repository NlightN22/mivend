import type { RequestContext } from '@vendure/core';
import { QueryTooLargeError } from 'shared';
import { describe, expect, it, vi } from 'vitest';
import type { Mock } from 'vitest';
import type { UnitActivityRow, UnitListInput, UnitListResult } from '@mivend/plugin-analytics';

import { FadingService } from '../../fading/fading.service';

const ctx = {} as RequestContext;
const counts = { ACTIVE: 5, FADING: 2, LOST: 1, NEW: 0 };
const unit = (unitId: string): UnitActivityRow => ({
    unitId,
    lastShipmentDate: new Date('2026-11-01T00:00:00Z'),
    firstShipmentDate: null,
    shipmentDays: 6,
    medianGapDays: '12.5',
    amount: '1500.25',
    state: 'FADING',
    daysSinceLast: 35,
    gapsSinceLast: '2.80',
    cycleDays: 12.5,
    cycleBasis: 'OWN',
    counterpartyId: unitId,
    deliveryPointId: null,
});
const ok = (ids: string[]): UnitListResult => ({
    outcome: 'OK',
    rows: ids.map(unit),
    totalItems: 8,
    stateCounts: counts,
});

function build(
    base: () => Promise<string[]>,
    analytics: (input: UnitListInput) => Promise<UnitListResult>,
): { service: FadingService; listUnits: Mock<(input: UnitListInput) => Promise<UnitListResult>> } {
    const listUnits = vi.fn(analytics);
    const service = new FadingService(
        { customerErpIds: vi.fn(base) } as never,
        {
            forCustomers: async (_c: unknown, ids: string[]) =>
                new Map(
                    ids.map(id => [
                        id,
                        {
                            counterpartyId: `id-${id}`,
                            name: `Customer ${id}`,
                            territoryNames: ['North'],
                            responsibleNames: ['Person 3'],
                        },
                    ]),
                ),
        } as never,
        { listUnits } as never,
    );
    return { service, listUnits };
}

describe('FadingService', () => {
    it('sends the scoped id set to the analytics service and shows the page as it came back', async () => {
        const { service, listUnits } = build(
            async () => ['a', 'b', 'c'],
            async () => ok(['b', 'a']),
        );
        const list = await service.list(ctx, { take: 2, skip: 0, states: ['FADING'] });
        expect(listUnits.mock.calls[0][0]).toMatchObject({
            counterpartyErpIds: ['a', 'b', 'c'],
            states: ['FADING'],
            sort: 'GAPS_SINCE_LAST_DESC',
            take: 2,
        });
        expect(list.items.map(i => i.counterpartyName)).toEqual(['Customer b', 'Customer a']);
        expect(list.items[0]).toMatchObject({
            amount: 150025,
            medianGapDays: 12.5,
            cycleDays: 12.5,
            cycleBasis: 'OWN',
            territoryNames: ['North'],
            responsibleNames: ['Person 3'],
            state: 'FADING',
        });
        expect(list).toMatchObject({ outcome: 'OK', totalItems: 8, scopeCustomers: 3 });
        expect(list.stateCounts).toEqual([
            { state: 'ACTIVE', customers: 5 },
            { state: 'FADING', customers: 2 },
            { state: 'LOST', customers: 1 },
            { state: 'NEW', customers: 0 },
        ]);
    });

    it('fails closed when the scope is larger than one analytics call, without calling it', async () => {
        const { service, listUnits } = build(
            async () => {
                throw new QueryTooLargeError(50_000);
            },
            async () => ok([]),
        );
        expect(await service.list(ctx, {})).toMatchObject({ outcome: 'TOO_LARGE', items: [] });
        expect(listUnits).not.toHaveBeenCalled();
    });

    it.each(['UNAVAILABLE', 'TOO_LARGE', 'NOT_CONFIGURED'] as const)(
        'shows no rows and the %s reason when the analytics service answers so',
        async outcome => {
            const { service } = build(
                async () => ['a'],
                async () => ({ outcome, rows: [], totalItems: 0, stateCounts: counts }),
            );
            expect(await service.list(ctx, {})).toEqual({
                outcome,
                items: [],
                totalItems: 0,
                stateCounts: [],
                scopeCustomers: 1,
            });
        },
    );

    it('an empty scope is a normal empty list, and the analytics service is asked about nobody', async () => {
        const { service, listUnits } = build(
            async () => [],
            async () => ({ outcome: 'OK', rows: [], totalItems: 0, stateCounts: counts }),
        );
        expect(await service.list(ctx, {})).toMatchObject({ outcome: 'OK', items: [] });
        expect(listUnits.mock.calls[0][0].counterpartyErpIds).toEqual([]);
    });

    it('rejects an unsupported sort before reading anything', async () => {
        const { service, listUnits } = build(
            async () => ['a'],
            async () => ok([]),
        );
        await expect(
            service.list(ctx, { sort: { field: 'gapsSinceLast', dir: 'ASC' } }),
        ).rejects.toThrow('Cannot sort');
        expect(listUnits).not.toHaveBeenCalled();
    });
});
