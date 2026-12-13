import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { dropTestSchema } from 'shared';

import { PartnerLifecycleMethod } from '../../lifecycle/entities/partner-lifecycle-method.entity';
import { PartnerLifecycleReason } from '../../lifecycle/entities/partner-lifecycle-reason.entity';
import { PartnerLifecycleRecord } from '../../lifecycle/entities/partner-lifecycle-record.entity';
import { PartnerLifecycleState } from '../../lifecycle/entities/partner-lifecycle-state.entity';
import { PartnerLifecycleTransition } from '../../lifecycle/entities/partner-lifecycle-transition.entity';
import type { PartnerLifecycleFacts } from '../../lifecycle/lifecycle-states';
import { createPartnerFixture, type PartnerFixture } from './partner-fixture';
import { code, mk, useFixture } from './partner-structure-helpers';

let f: PartnerFixture;
let method: PartnerLifecycleMethod;
const TODAY = '2026-12-13';

const params = (): PartnerLifecycleMethod & { id: number } => method as never;
const steady: PartnerLifecycleFacts = {
    daysSinceLast: 5,
    firstShipmentDaysAgo: 500,
    amountCurrentMinor: 1000,
    amountPreviousMinor: 1000,
};
const apply = (
    id: number,
    facts: PartnerLifecycleFacts,
    day = TODAY,
): ReturnType<typeof f.lifecycleApply.apply> =>
    f.lifecycleApply.apply(f.ctx, params(), new Map([[id, facts]]), day);
const transitions = (id: number): Promise<PartnerLifecycleTransition[]> =>
    f.dataSource
        .getRepository(PartnerLifecycleTransition)
        .find({ where: { partnerId: id }, order: { id: 'ASC' } });

beforeAll(async () => {
    f = await createPartnerFixture('partners_lifecycle');
    useFixture(f);
});
beforeEach(async () => {
    await f.reset();
    method = await f.dataSource.getRepository(PartnerLifecycleMethod).save(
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
    await f.dataSource
        .getRepository(PartnerLifecycleReason)
        .save(new PartnerLifecycleReason({ code: 'price', sortOrder: 10 }));
});
afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

describe('apply', () => {
    it('writes the first state with a transition naming the method, and a repeat writes nothing more', async () => {
        const p = await mk('A');
        expect(await apply(p.id, steady)).toEqual({ changed: 1, unchanged: 0 });
        expect(await apply(p.id, steady)).toEqual({ changed: 0, unchanged: 1 });
        const rows = await transitions(p.id);
        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({
            fromState: null,
            toState: 'active',
            transitionDate: TODAY,
            methodId: method.id,
        });
    });

    it('records the history active, fading, lost, recovered with the date of each change', async () => {
        const p = await mk('A');
        await apply(p.id, steady, '2026-01-01');
        await apply(p.id, { ...steady, amountCurrentMinor: 0, daysSinceLast: 120 }, '2026-04-01');
        await apply(p.id, { ...steady, amountCurrentMinor: 0, daysSinceLast: 400 }, '2026-06-01');
        await apply(p.id, steady, '2026-09-01');
        const rows = await transitions(p.id);
        expect(rows.map(r => [r.fromState, r.toState, r.transitionDate])).toEqual([
            [null, 'active', '2026-01-01'],
            ['active', 'fading', '2026-04-01'],
            ['fading', 'lost', '2026-06-01'],
            ['lost', 'recovered', '2026-09-01'],
        ]);
        const state = await f.dataSource.getRepository(PartnerLifecycleState).findOneByOrFail({});
        expect(state).toMatchObject({ state: 'recovered', since: '2026-09-01' });
    });

    it('leaves a partner with no shipments without a state', async () => {
        const p = await mk('A');
        const none = {
            ...steady,
            daysSinceLast: null,
            firstShipmentDaysAgo: null,
            amountCurrentMinor: 0,
        };
        expect(await apply(p.id, none)).toEqual({ changed: 0, unchanged: 0 });
        expect(await f.dataSource.getRepository(PartnerLifecycleState).count()).toBe(0);
    });

    it('two concurrent runs over one partner make exactly one transition', async () => {
        const p = await mk('A');
        const results = await Promise.all(Array.from({ length: 6 }, () => apply(p.id, steady)));
        expect(results.reduce((sum, r) => sum + r.changed, 0)).toBe(1);
        expect(await transitions(p.id)).toHaveLength(1);
        expect(await f.dataSource.getRepository(PartnerLifecycleState).count()).toBe(1);
    });

    it('batches over overlapping partners in opposite orders do not deadlock', async () => {
        const a = await mk('A');
        const b = await mk('B');
        const facts = (ids: number[]): Map<number, PartnerLifecycleFacts> =>
            new Map(ids.map(id => [id, steady]));
        await Promise.all([
            f.lifecycleApply.apply(f.ctx, params(), facts([a.id, b.id]), TODAY),
            f.lifecycleApply.apply(f.ctx, params(), facts([b.id, a.id]), TODAY),
        ]);
        expect(await f.dataSource.getRepository(PartnerLifecycleState).count()).toBe(2);
    });
});

describe('read and scope', () => {
    it('lists states only for partners inside the partner scope', async () => {
        const a = await mk('A');
        const b = await mk('B');
        await f.dataSource.query(
            `UPDATE partner SET "responsibleAdministratorId" = '2' WHERE id = $1`,
            [b.id],
        );
        await apply(a.id, steady);
        await apply(b.id, steady);
        f.state.scope = { kind: 'own', administratorId: 1 };
        const own = await f.lifecycleRead.states(f.ctx, [a.id, b.id]);
        expect(own.map(s => s.partnerId)).toEqual([a.id]);
        expect(own[0]).toMatchObject({ state: 'active', since: TODAY, methodVersion: 1 });
        expect(await f.lifecycleRead.transitions(f.ctx, b.id, {})).toEqual({
            items: [],
            totalItems: 0,
        });
    });
});

describe('manager record', () => {
    const latest = async (id: number): Promise<number> =>
        Number((await transitions(id)).slice(-1)[0].id);

    it('appends a record with reason, action and follow-up, newest first in the history', async () => {
        const p = await mk('A');
        await apply(p.id, { ...steady, amountCurrentMinor: 0, daysSinceLast: 120 });
        const transitionId = await latest(p.id);
        await f.lifecycleRecord.record(f.ctx, {
            transitionId,
            reasonCode: 'price',
            comment: ' first ',
        });
        await f.lifecycleRecord.record(f.ctx, {
            transitionId,
            reasonCode: 'price',
            actionText: 'call',
            followUpOn: '2999-01-01',
        });
        const { items } = await f.lifecycleRead.transitions(f.ctx, p.id, {});
        expect(items[0].records.map(r => r.comment)).toEqual([null, 'first']);
        expect(items[0].records[0]).toMatchObject({
            reasonCode: 'price',
            actionText: 'call',
            followUpOn: '2999-01-01',
        });
    });

    it('refuses an unknown or switched-off reason, a past follow-up and an oversized text', async () => {
        const p = await mk('A');
        await apply(p.id, steady);
        const transitionId = await latest(p.id);
        await f.dataSource
            .getRepository(PartnerLifecycleReason)
            .update({ code: 'price' }, { isActive: false });
        expect(
            await code(f.lifecycleRecord.record(f.ctx, { transitionId, reasonCode: 'price' })),
        ).toBe('PARTNER_LIFECYCLE_REASON_UNKNOWN');
        await f.dataSource
            .getRepository(PartnerLifecycleReason)
            .update({ code: 'price' }, { isActive: true });
        expect(
            await code(
                f.lifecycleRecord.record(f.ctx, {
                    transitionId,
                    reasonCode: 'price',
                    followUpOn: '2020-01-01',
                }),
            ),
        ).toBe('PARTNER_LIFECYCLE_FOLLOW_UP_PAST');
        expect(
            await code(
                f.lifecycleRecord.record(f.ctx, {
                    transitionId,
                    reasonCode: 'price',
                    comment: 'x'.repeat(2001),
                }),
            ),
        ).toBe('PARTNER_LIFECYCLE_TEXT_TOO_LONG');
        expect(await f.dataSource.getRepository(PartnerLifecycleRecord).count()).toBe(0);
    });

    it('refuses a partner outside the write scope', async () => {
        const p = await mk('A');
        await apply(p.id, steady);
        const transitionId = await latest(p.id);
        await f.dataSource.query(
            `UPDATE partner SET "responsibleAdministratorId" = '2' WHERE id = $1`,
            [p.id],
        );
        f.state.scope = { kind: 'own', administratorId: 1 };
        await expect(
            f.lifecycleRecord.record(f.ctx, { transitionId, reasonCode: 'price' }),
        ).rejects.toThrow();
        expect(await f.dataSource.getRepository(PartnerLifecycleRecord).count()).toBe(0);
    });
});
