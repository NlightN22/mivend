import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { dropTestSchema } from 'shared';

import { Partner } from '../../entities/partner.entity';
import { createPartnerFixture, type PartnerFixture } from './partner-fixture';
import { assertInvariants, mk, open, useFixture } from './partner-structure-helpers';

// Real Postgres: an external transaction holds the source row so a merge is parked at its read when the rival starts.
let f: PartnerFixture;

beforeAll(async () => {
    f = await createPartnerFixture('partners_race');
    useFixture(f);
});
beforeEach(async () => {
    await f.reset();
});
afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

const pause = (ms: number): Promise<void> => new Promise(resolve => setTimeout(resolve, ms));

async function parkedMerge<T>(
    sourceId: number,
    targetId: number,
    rival: () => Promise<T>,
): Promise<{ merge: PromiseSettledResult<void>; rival: PromiseSettledResult<T> }> {
    const holder = f.dataSource.createQueryRunner();
    await holder.connect();
    await holder.startTransaction();
    await holder.query('SELECT id FROM partner WHERE id = $1 FOR UPDATE', [sourceId]);
    const merge = f.structure.mergePartners(f.ctx, sourceId, targetId, 'r');
    await pause(400);
    const other = rival();
    await pause(400);
    await holder.commitTransaction();
    await holder.release();
    const [m, r] = await Promise.allSettled([merge, other]);
    return { merge: m, rival: r };
}

describe('merge against concurrent partner writes', () => {
    it('refuses a rename of the source that waits behind the merge and never overwrites it', async () => {
        const a = await mk('A', 1);
        const b = await mk('B');
        const out = await parkedMerge(a.id, b.id, () =>
            f.write.update(f.ctx, a.id, { name: 'Renamed' }),
        );
        expect(out.merge.status).toBe('fulfilled');
        expect(out.rival.status).toBe('rejected');
        const row = await f.dataSource.getRepository(Partner).findOneByOrFail({ id: a.id });
        expect(row).toMatchObject({ name: 'A', retiredIntoPartnerId: b.id });
        expect((await open(b.id)).length).toBe(3);
        await assertInvariants();
    });

    it('keeps a review resolved while the merge waits', async () => {
        const a = await mk('A', 1);
        const b = await mk('B');
        await f.dataSource
            .getRepository(Partner)
            .update({ id: a.id }, { reviewReason: 'oversized' });
        const out = await parkedMerge(a.id, b.id, () =>
            f.structure.resolveReview(f.ctx, a.id, 'r'),
        );
        expect(out.merge.status).toBe('fulfilled');
        const row = await f.dataSource.getRepository(Partner).findOneByOrFail({ id: a.id });
        expect(row.retiredIntoPartnerId).toBe(b.id);
        expect(row.reviewReason).toBe(out.rival.status === 'fulfilled' ? null : 'oversized');
        await assertInvariants();
    });
});
