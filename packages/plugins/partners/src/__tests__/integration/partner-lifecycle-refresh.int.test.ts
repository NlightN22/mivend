import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { dropTestSchema } from 'shared';
import type {
    CustomerBaseAnalyticsService,
    UnitActivityRow,
    UnitListResult,
    UnitWindowInput,
} from '@mivend/plugin-analytics';

import { PartnerLifecycleMethod } from '../../lifecycle/entities/partner-lifecycle-method.entity';
import { PartnerLifecycleState } from '../../lifecycle/entities/partner-lifecycle-state.entity';
import { PartnerLifecycleTransition } from '../../lifecycle/entities/partner-lifecycle-transition.entity';
import { LifecycleFactsService } from '../../lifecycle/lifecycle-facts.service';
import { LifecycleMethodService } from '../../lifecycle/lifecycle-method.service';
import { LifecycleRefreshService } from '../../lifecycle/lifecycle-refresh.service';
import { createPartnerFixture, type PartnerFixture } from './partner-fixture';
import { mk, useFixture } from './partner-structure-helpers';

let f: PartnerFixture;
const NOW = new Date('2026-12-13T10:00:00Z');
const ago = (days: number): Date => new Date(NOW.getTime() - days * 86_400_000);

interface Sales {
    last: number;
    first: number;
    current: string;
    previous: string;
}
let sales = new Map<string, Sales>();
let failing = false;
const asked: UnitWindowInput[] = [];

const row = (erpId: string, s: Sales, previous: boolean): UnitActivityRow =>
    ({
        unitId: erpId,
        counterpartyId: erpId,
        lastShipmentDate: ago(s.last),
        firstShipmentDate: ago(s.first),
        amount: previous ? s.previous : s.current,
    }) as UnitActivityRow;

const analytics = {
    listAllUnits: async (input: UnitWindowInput): Promise<UnitListResult> => {
        asked.push(input);
        if (failing)
            return { outcome: 'UNAVAILABLE', rows: [], totalItems: 0, stateCounts: {} as never };
        const rows = input.counterpartyErpIds.flatMap(id =>
            sales.has(id) ? [row(id, sales.get(id)!, input.endsDaysAgo > 0)] : [],
        );
        return { outcome: 'OK', rows, totalItems: rows.length, stateCounts: {} as never };
    },
} as unknown as CustomerBaseAnalyticsService;

const erpIdOf = async (counterpartyId: number): Promise<string> =>
    (
        await f.dataSource.query(`SELECT "erpId" FROM counterparty WHERE id = $1`, [counterpartyId])
    )[0].erpId;
const refresh = (): Promise<unknown> =>
    new LifecycleRefreshService(
        f.connection,
        new LifecycleMethodService(f.connection),
        new LifecycleFactsService(analytics),
        f.lifecycleApply,
    ).run(f.ctx, NOW);
const states = async (): Promise<Array<{ partnerId: number; state: string }>> =>
    (
        await f.dataSource
            .getRepository(PartnerLifecycleState)
            .find({ order: { partnerId: 'ASC' } })
    ).map(s => ({ partnerId: s.partnerId, state: s.state }));

beforeAll(async () => {
    f = await createPartnerFixture('partners_lifecycle_refresh');
    useFixture(f);
});
beforeEach(async () => {
    await f.reset();
    sales = new Map();
    failing = false;
    asked.length = 0;
    await f.dataSource.getRepository(PartnerLifecycleMethod).save(
        new PartnerLifecycleMethod({
            version: 1,
            isCurrent: true,
            windowDays: 90,
            lostAfterDays: 365,
            newWithinDays: 90,
            decliningPercent: 50,
            recoveredHoldDays: 90,
        }),
    );
});
afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

describe('refresh', () => {
    it('judges a partner active when one of its counterparties buys, although the other is lost', async () => {
        const p = await mk('A', 1);
        sales.set(await erpIdOf(p.cps[0]), {
            last: 3,
            first: 800,
            current: '10.00',
            previous: '10.00',
        });
        sales.set(await erpIdOf(p.cps[1]), {
            last: 500,
            first: 700,
            current: '0.00',
            previous: '0.00',
        });
        expect(await refresh()).toMatchObject({ outcome: 'OK', partners: 1, changed: 1 });
        expect(await states()).toEqual([{ partnerId: p.id, state: 'active' }]);
        expect(asked.map(a => a.endsDaysAgo)).toEqual([0, 90]);
    });

    it('is idempotent: a second run the same day writes no transition', async () => {
        const p = await mk('A');
        sales.set(await erpIdOf(p.cps[0]), {
            last: 3,
            first: 800,
            current: '10.00',
            previous: '10.00',
        });
        await refresh();
        expect(await refresh()).toMatchObject({ changed: 0 });
        expect(await f.dataSource.getRepository(PartnerLifecycleTransition).count()).toBe(1);
    });

    it('writes nothing and reports the outcome when the analytics service fails', async () => {
        const p = await mk('A');
        sales.set(await erpIdOf(p.cps[0]), {
            last: 3,
            first: 800,
            current: '10.00',
            previous: '10.00',
        });
        failing = true;
        expect(await refresh()).toMatchObject({ outcome: 'UNAVAILABLE', changed: 0 });
        expect(await states()).toEqual([]);
    });

    it('reads many partners in pages and states each one', async () => {
        for (let i = 0; i < 120; i++) {
            const p = await mk(`P${i}`);
            sales.set(await erpIdOf(p.cps[0]), {
                last: 3,
                first: 800,
                current: '10.00',
                previous: '10.00',
            });
        }
        expect(await refresh()).toMatchObject({ partners: 120, changed: 120 });
        expect((await states()).length).toBe(120);
    }, 120_000);
});
