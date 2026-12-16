import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { dropTestSchema } from 'shared';

import type { EmptyEvaluation, EmptyOptions } from '../../empty/partner-empty.port';
import { Partner } from '../../entities/partner.entity';
import { PartnerCounterparty } from '../../entities/partner-counterparty.entity';
import { PartnerStructureLog } from '../../entities/partner-structure-log.entity';
import { createPartnerFixture, type PartnerFixture } from './partner-fixture';
import { mk, open, useFixture } from './partner-structure-helpers';

// Real Postgres: the empty-partner sweep, the stream hook and the guarded deactivation and reactivation.
let f: PartnerFixture;
const calls: Array<{ partnerId: number; options: EmptyOptions }> = [];

beforeAll(async () => {
    f = await createPartnerFixture('partners_empty');
    useFixture(f);
    f.emptyPort.register(async (ctx, partnerId, options): Promise<EmptyEvaluation> => {
        calls.push({ partnerId, options });
        if (options.dryRun) return { decision: 'deactivated', detail: null };
        const done = await f.partnerDeactivation.retireEmpty(ctx, partnerId);
        return { decision: done ? 'deactivated' : 'skipped', detail: null };
    });
});
beforeEach(async () => {
    calls.length = 0;
    await f.reset();
});
afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

const aged = (counterpartyId: number): Promise<unknown> =>
    f.dataSource
        .getRepository(PartnerCounterparty)
        .update({ counterpartyId }, { validFrom: '2020-01-01' });
const deactivate = (id: number): Promise<unknown> =>
    f.dataSource.query(`UPDATE counterparty SET "isActive" = false WHERE id = $1`, [id]);
const closeLink = (counterpartyId: number): Promise<unknown> =>
    f.dataSource
        .getRepository(PartnerCounterparty)
        .update({ counterpartyId }, { validTo: '2026-01-01' });
const status = async (id: number): Promise<string> =>
    (await f.dataSource.getRepository(Partner).findOneByOrFail({ id })).status;
const ops = (operation: string): Promise<PartnerStructureLog[]> =>
    f.dataSource.getRepository(PartnerStructureLog).find({ where: { operation } });

describe('partner without an open counterparty link', () => {
    it('is evaluated by the stream hook when its last link is closed, not before', async () => {
        const p = await mk('A', 1);
        await aged(p.cps[0]);
        await aged(p.cps[1]);
        await deactivate(p.cps[1]);
        await f.inactiveLinks.closeIfInactive(f.ctx, p.cps[1], 'r');
        expect(await status(p.id)).toBe('active');
        await deactivate(p.cps[0]);
        await f.inactiveLinks.closeIfInactive(f.ctx, p.cps[0], 'r');
        expect(await status(p.id)).toBe('inactive');
        expect(await ops('retire-empty')).toMatchObject([{ partnerIds: [p.id] }]);
    });

    it('is never deactivated by the guarded writer while a link is open', async () => {
        const p = await mk('A');
        expect(await f.partnerDeactivation.retireEmpty(f.ctx, p.id)).toBe(false);
        expect(await status(p.id)).toBe('active');
    });

    it('lists only active partners without an open link, dry run changes nothing', async () => {
        const empty = await mk('A');
        const linked = await mk('B');
        await aged(empty.cps[0]);
        await closeLink(empty.cps[0]);
        const dry = await f.emptySweep.run(f.ctx, { dryRun: true });
        expect(dry.partners.map(r => r.partnerId)).toEqual([empty.id]);
        expect(dry.partners[0].decision).toBe('deactivated');
        expect(await status(empty.id)).toBe('active');
        expect(await status(linked.id)).toBe('active');
        expect(calls.every(c => c.options.dryRun)).toBe(true);
    });

    it('deactivates in a live run, then finds nothing, and pages by cursor', async () => {
        const a = await mk('A');
        const b = await mk('B');
        const c = await mk('C');
        for (const x of [a, b, c]) {
            await aged(x.cps[0]);
            await closeLink(x.cps[0]);
        }
        const first = await f.emptySweep.run(f.ctx, { dryRun: true }, 2, 1);
        expect(first.hasMore).toBe(true);
        expect(first.scanned).toBe(2);
        const rest = await f.emptySweep.run(
            f.ctx,
            { dryRun: true, afterPartnerId: first.nextAfterPartnerId ?? 0 },
            2,
            1,
        );
        expect(rest.partners.map(r => r.partnerId)).toEqual([c.id]);
        const live = await f.emptySweep.run(f.ctx, { dryRun: false });
        expect(live.deactivated).toBe(3);
        expect((await f.emptySweep.run(f.ctx, { dryRun: false })).scanned).toBe(0);
        expect(await ops('retire-empty')).toHaveLength(3);
    });

    it('is reactivated when a counterparty is linked again, only after an automatic deactivation', async () => {
        const p = await mk('A');
        await aged(p.cps[0]);
        await closeLink(p.cps[0]);
        await f.emptySweep.run(f.ctx, { dryRun: false });
        expect(await status(p.id)).toBe('inactive');
        await f.dataSource.getRepository(PartnerCounterparty).delete({ counterpartyId: p.cps[0] });
        await f.links.insertOpen(f.ctx, p.id, p.cps[0], null);
        expect(await status(p.id)).toBe('active');
        expect(await ops('reactivate-linked')).toHaveLength(1);
        expect((await open(p.id)).length).toBe(1);
    });

    it('leaves a partner inactive for another reason inactive when linked', async () => {
        const p = await mk('A');
        await f.dataSource.getRepository(Partner).update(p.id, { status: 'inactive' });
        await f.partnerDeactivation.reactivateLinked(f.ctx, p.id);
        expect(await status(p.id)).toBe('inactive');
    });

    it('two sweeps at once deactivate each partner once', async () => {
        const p = await mk('A');
        await aged(p.cps[0]);
        await closeLink(p.cps[0]);
        await Promise.all([
            f.emptySweep.run(f.ctx, { dryRun: false }),
            f.emptySweep.run(f.ctx, { dryRun: false }),
        ]);
        expect(await ops('retire-empty')).toHaveLength(1);
    });
});
