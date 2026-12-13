import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { dropTestSchema } from 'shared';

import { Partner } from '../../entities/partner.entity';
import { PartnerCounterparty } from '../../entities/partner-counterparty.entity';
import { todayIso } from '../../date-today';
import { createPartnerFixture, type PartnerFixture } from './partner-fixture';
import { assertInvariants, code, logs, mk, open, useFixture } from './partner-structure-helpers';

// Real Postgres: operations hold the invariants through locks, the exclusion constraint and the open-link index.
let f: PartnerFixture;

beforeAll(async () => {
    f = await createPartnerFixture('partners_structure');
    useFixture(f);
});
beforeEach(async () => {
    await f.reset();
});
afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

describe('move counterparty', () => {
    it('closes the open link, opens one on the target and writes one log row', async () => {
        const a = await mk('A', 1);
        const b = await mk('B');
        await f.dataSource
            .getRepository(PartnerCounterparty)
            .update({ counterpartyId: a.cps[1] }, { validFrom: '2020-01-01' });
        await f.structure.moveCounterparty(f.ctx, a.cps[1], b.id, ' consolidated ');
        const history = await f.dataSource
            .getRepository(PartnerCounterparty)
            .find({ where: { counterpartyId: a.cps[1] }, order: { id: 'ASC' } });
        expect(history.map(r => [r.partnerId, r.validFrom, r.validTo])).toEqual([
            [a.id, '2020-01-01', todayIso()],
            [b.id, todayIso(), null],
        ]);
        const [entry] = await logs();
        expect(entry).toMatchObject({
            operation: 'move',
            reason: 'consolidated',
            actorAdministratorId: '1',
            effectiveDate: todayIso(),
            partnerIds: [a.id, b.id],
            counterpartyIds: [a.cps[1]],
        });
        expect(await logs()).toHaveLength(1);
        await assertInvariants();
    });

    it('deletes a same-day link instead of keeping an empty period', async () => {
        const a = await mk('A', 1);
        const b = await mk('B');
        await f.structure.moveCounterparty(f.ctx, a.cps[1], b.id, 'r');
        const rows = await f.dataSource
            .getRepository(PartnerCounterparty)
            .find({ where: { counterpartyId: a.cps[1] } });
        expect(rows.map(r => r.partnerId)).toEqual([b.id]);
    });

    it('refuses the last counterparty, the same partner, a missing reason and a retired target', async () => {
        const a = await mk('A');
        const b = await mk('B', 1);
        expect(await code(f.structure.moveCounterparty(f.ctx, a.cps[0], b.id, 'r'))).toBe(
            'PARTNER_LAST_COUNTERPARTY',
        );
        expect(await code(f.structure.moveCounterparty(f.ctx, b.cps[1], b.id, 'r'))).toBe(
            'PARTNER_SAME_PARTNER',
        );
        expect(await code(f.structure.moveCounterparty(f.ctx, b.cps[1], a.id, ' '))).toBe(
            'PARTNER_REASON_REQUIRED',
        );
        await f.structure.mergePartners(f.ctx, a.id, b.id, 'r');
        const c = await mk('C', 1);
        expect(await code(f.structure.moveCounterparty(f.ctx, c.cps[1], a.id, 'r'))).toBe(
            'PARTNER_RETIRED',
        );
        await assertInvariants();
    });

    it('refuses without write access to the counterparty or either partner and logs nothing', async () => {
        const a = await mk('A', 1);
        const b = await mk('B');
        f.state.unwritableCounterparties = [a.cps[1]];
        await expect(f.structure.moveCounterparty(f.ctx, a.cps[1], b.id, 'r')).rejects.toThrow();
        f.state.unwritableCounterparties = [];
        f.state.scope = { kind: 'own', administratorId: 2 };
        await expect(f.structure.moveCounterparty(f.ctx, a.cps[1], b.id, 'r')).rejects.toThrow();
        expect(await logs()).toHaveLength(0);
        expect((await open(a.id)).length).toBe(2);
    });

    it('lets one of two concurrent moves of the same counterparty win and keeps the invariants', async () => {
        const a = await mk('A', 2);
        const b = await mk('B');
        const c = await mk('C');
        const results = await Promise.allSettled([
            f.structure.moveCounterparty(f.ctx, a.cps[1], b.id, 'r'),
            f.structure.moveCounterparty(f.ctx, a.cps[1], c.id, 'r'),
        ]);
        expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
        expect(await logs()).toHaveLength(1);
        await assertInvariants();
    });

    it('never empties a partner when its last two counterparties move out at once', async () => {
        const a = await mk('A', 1);
        const b = await mk('B');
        const results = await Promise.allSettled(
            a.cps.map(c => f.structure.moveCounterparty(f.ctx, c, b.id, 'r')),
        );
        expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
        await assertInvariants();
    });
});

describe('split partner', () => {
    it('creates an active partner with the chosen counterparties and the same owner', async () => {
        const a = await mk('A', 2);
        const created = await f.structure.splitPartner(
            f.ctx,
            a.id,
            [a.cps[1], a.cps[2], a.cps[1]],
            ' Second ',
            'independent centers',
        );
        expect(created).toMatchObject({ name: 'Second', status: 'active' });
        expect((await f.read.get(f.ctx, Number(created.id)))?.responsibleAdministratorId).toBe('1');
        expect(created.uuid).toMatch(/^[0-9a-f-]{36}$/);
        expect(created.number).toMatch(/^\d+$/);
        expect((await open(Number(created.id))).map(r => r.counterpartyId).sort()).toEqual(
            [a.cps[1], a.cps[2]].sort(),
        );
        expect((await open(a.id)).map(r => r.counterpartyId)).toEqual([a.cps[0]]);
        expect((await logs())[0]).toMatchObject({
            operation: 'split',
            partnerIds: [a.id, Number(created.id)],
        });
        await assertInvariants();
    });

    it('refuses taking every counterparty, a foreign one, none, or a blank name or reason', async () => {
        const a = await mk('A', 1);
        const b = await mk('B');
        expect(await code(f.structure.splitPartner(f.ctx, a.id, a.cps, 'N', 'r'))).toBe(
            'PARTNER_LAST_COUNTERPARTY',
        );
        expect(await code(f.structure.splitPartner(f.ctx, a.id, [b.cps[0]], 'N', 'r'))).toBe(
            'PARTNER_COUNTERPARTY_NOT_LINKED',
        );
        expect(await code(f.structure.splitPartner(f.ctx, a.id, [], 'N', 'r'))).toBe(
            'PARTNER_COUNTERPARTIES_REQUIRED',
        );
        expect(await code(f.structure.splitPartner(f.ctx, a.id, [a.cps[1]], ' ', 'r'))).toBe(
            'PARTNER_NAME_REQUIRED',
        );
        expect(await code(f.structure.splitPartner(f.ctx, a.id, [a.cps[1]], 'N', ''))).toBe(
            'PARTNER_REASON_REQUIRED',
        );
        expect(await f.dataSource.getRepository(Partner).count()).toBe(2);
        expect(await logs()).toHaveLength(0);
    });

    it('rolls the new partner back when the link step fails', async () => {
        const a = await mk('A', 2);
        f.state.unwritableCounterparties = [a.cps[2]];
        await expect(
            f.structure.splitPartner(f.ctx, a.id, [a.cps[1], a.cps[2]], 'N', 'r'),
        ).rejects.toThrow();
        expect(await f.dataSource.getRepository(Partner).count()).toBe(1);
    });

    it('lets two concurrent splits taking all counterparties leave the source one', async () => {
        const a = await mk('A', 1);
        const results = await Promise.allSettled([
            f.structure.splitPartner(f.ctx, a.id, [a.cps[0]], 'X', 'r'),
            f.structure.splitPartner(f.ctx, a.id, [a.cps[1]], 'Y', 'r'),
        ]);
        expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
        await assertInvariants();
    });
});
