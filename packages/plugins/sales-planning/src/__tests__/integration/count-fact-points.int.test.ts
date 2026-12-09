import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { dropTestSchema } from 'shared';

import { deliveryPointBase } from '../../count-fact-points';
import { createCompositionFixture, type CompositionFixture } from './composition-fixture';

// Real Postgres: the delivery-point base counts active points; a counterparty without any counts as one unit.
let f: CompositionFixture;

beforeAll(async () => {
    f = await createCompositionFixture('count_fact_points');
});

beforeEach(async () => {
    await f.reset();
});

afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

async function point(counterpartyErpId: string, erpId: string, active: boolean): Promise<void> {
    await f.dataSource.query(
        `INSERT INTO "trading_point" ("uuid", "erpId", "counterpartyId", "name", "address", "isActive")
         SELECT gen_random_uuid(), $2, c."id", $2, 'address', $3 FROM "counterparty" c WHERE c."erpId" = $1`,
        [counterpartyErpId, erpId, active],
    );
}

describe('delivery-point base', () => {
    it('counts the active points of the members and a pointless member as one unit', async () => {
        await point('cp-1', 'tp-1', true);
        await point('cp-1', 'tp-2', true);
        await point('cp-1', 'tp-3', false);
        expect(await deliveryPointBase(f.connection, f.ctx, ['cp-1', 'cp-2'])).toBe(3);
    });

    it('counts a member whose points are all inactive as one unit', async () => {
        await point('cp-1', 'tp-1', false);
        expect(await deliveryPointBase(f.connection, f.ctx, ['cp-1', 'cp-2'])).toBe(2);
    });

    it('ignores the points of counterparties outside the members', async () => {
        await point('cp-2', 'tp-9', true);
        await point('cp-2', 'tp-8', true);
        expect(await deliveryPointBase(f.connection, f.ctx, ['cp-1'])).toBe(1);
    });

    it('is zero without members', async () => {
        expect(await deliveryPointBase(f.connection, f.ctx, [])).toBe(0);
    });
});
