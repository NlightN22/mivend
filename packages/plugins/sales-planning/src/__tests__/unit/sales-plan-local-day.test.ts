import { afterEach, describe, expect, it, vi } from 'vitest';

import { SalesPlanTerritoryService } from '../../sales-plan-territory.service';

describe('the day a plan composition is re-taken on', () => {
    afterEach(() => {
        vi.useRealTimers();
        vi.unstubAllEnvs();
    });

    it('is the local day territory changes are dated by, ahead of UTC after local midnight', async () => {
        vi.stubEnv('TZ', 'Etc/GMT-7');
        vi.useFakeTimers({ now: new Date('2026-03-10T20:00:00Z') });
        const service = Object.create(
            SalesPlanTerritoryService.prototype,
        ) as SalesPlanTerritoryService;
        const compose = vi.spyOn(service, 'compose').mockResolvedValue({
            snapshot: {} as never,
            composition: { head: null, assignee: null, customers: [] } as never,
        });
        const plan = { territoryId: 1, periodStart: '2026-03-01' } as never;

        await service
            .retake({} as never, plan, { kpis: {}, sets: [] } as never, [])
            .catch(() => {});

        expect(compose.mock.calls[0][2]).toBe('2026-03-11');
    });
});
