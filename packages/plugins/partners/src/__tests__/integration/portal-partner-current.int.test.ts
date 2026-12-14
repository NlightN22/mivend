import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
    applyCounterpartyFilterParameter,
    Counterparty,
    PortalPartnerGate,
} from '@mivend/plugin-counterparty';
import type { RequestContext } from '@vendure/core';
import { dropTestSchema } from 'shared';

import { PortalPartnerSourceService } from '../../portal-partner-source.service';
import { createPartnerFixture, type PartnerFixture } from './partner-fixture';

let f: PartnerFixture;
let gate: PortalPartnerGate;

beforeAll(async () => {
    f = await createPartnerFixture('portal_partner_current');
    gate = new PortalPartnerGate();
    new PortalPartnerSourceService(f.connection as never, gate, f.scopes, f.read).onModuleInit();
});
beforeEach(() => f.reset());
afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

const partnerOf = async (name: string, responsible = '1'): Promise<number> =>
    Number(
        (
            await f.write.create(f.ctx, {
                counterpartyId: String(await f.counterparty(name)),
                name,
                responsibleAdministratorId: responsible,
            })
        ).id,
    );

async function ids(hasPartner: boolean): Promise<number[]> {
    const qb = f.dataSource.getRepository(Counterparty).createQueryBuilder('c').select('c.id');
    applyCounterpartyFilterParameter(qb, { hasPartner: { eq: hasPartner } });
    return (await qb.orderBy('c.id').getMany()).map(c => c.id as number);
}

async function setup(): Promise<Record<'member' | 'retired' | 'closed' | 'lonely', number>> {
    const [a, b] = [await partnerOf('A'), await partnerOf('B')];
    const member = await f.counterparty('Member');
    const retired = await f.counterparty('Retired');
    const closed = await f.counterparty('Closed');
    const lonely = await f.counterparty('Lonely');
    await f.links.link(f.ctx, a, member);
    await f.links.link(f.ctx, b, retired);
    await f.dataSource.query('UPDATE partner SET "retiredIntoPartnerId" = $1 WHERE id = $2', [
        a,
        b,
    ]);
    await f.dataSource.query(
        `INSERT INTO partner_counterparty ("partnerId", "counterpartyId", "validFrom", "validTo")
         VALUES ($1, $2, '2020-01-01', '2021-01-01')`,
        [a, closed],
    );
    return { member, retired, closed, lonely };
}

describe('current partner of a counterparty', () => {
    it('is the open link of a live partner; a retired partner, a closed link and no link count as none', async () => {
        const c = await setup();
        const found = await gate.currentPartners(f.ctx, Object.values(c));
        expect([...found.keys()]).toContain(String(c.member));
        expect(found.get(String(c.member))).toMatchObject({ name: 'A' });
        for (const none of [c.retired, c.closed, c.lonely]) {
            expect(found.has(String(none))).toBe(false);
        }
    });

    it('answers an empty list without a query', async () => {
        expect((await gate.currentPartners(f.ctx, [])).size).toBe(0);
    });

    it('hides id, number and name of a partner outside the caller partner scope, not its existence', async () => {
        const own = await partnerOf('Own', '2');
        const foreign = await partnerOf('Foreign', '3');
        f.state.scope = { kind: 'department', administratorId: 2, teamManagerIds: [] };
        const ownCp = await f.dataSource.query(
            'SELECT "counterpartyId" FROM partner_counterparty WHERE "partnerId" = $1',
            [own],
        );
        const foreignCp = await f.dataSource.query(
            'SELECT "counterpartyId" FROM partner_counterparty WHERE "partnerId" = $1',
            [foreign],
        );
        const found = await gate.currentPartners(f.ctx, [
            ownCp[0].counterpartyId,
            foreignCp[0].counterpartyId,
        ]);
        expect(found.get(String(ownCp[0].counterpartyId))).toMatchObject({ name: 'Own' });
        expect(found.get(String(foreignCp[0].counterpartyId))).toEqual({
            id: null,
            number: null,
            name: null,
        });
    });

    it('masks the partner of a caller without ReadPartners even inside its partner scope', async () => {
        const own = await partnerOf('Own', '2');
        f.state.scope = { kind: 'department', administratorId: 2, teamManagerIds: [] };
        const [row] = await f.dataSource.query(
            'SELECT "counterpartyId" FROM partner_counterparty WHERE "partnerId" = $1',
            [own],
        );
        const noRight = { ...f.ctx, userHasPermissions: () => false } as unknown as RequestContext;
        const found = await gate.currentPartners(noRight, [row.counterpartyId]);
        expect(found.get(String(row.counterpartyId))).toEqual({
            id: null,
            number: null,
            name: null,
        });
    });
});

describe('hasPartner list filter', () => {
    it('splits the counterparties into those with and without a current partner, the readiness predicate', async () => {
        const c = await setup();
        const withPartner = await ids(true);
        const without = await ids(false);
        expect(withPartner).toContain(c.member);
        for (const none of [c.retired, c.closed, c.lonely]) {
            expect(without).toContain(none);
            expect(withPartner).not.toContain(none);
        }
        const total = await f.dataSource.getRepository(Counterparty).count();
        expect(withPartner.length + without.length).toBe(total);
        const readiness: Array<{ id: number }> = await f.dataSource.query(
            `SELECT c.id FROM counterparty c WHERE NOT (${gate['source']!.currentPartnerSql('c')}) ORDER BY c.id`,
        );
        expect(without).toEqual(readiness.map(r => r.id));
    });

    it('counts a partner the caller cannot see as a partner', async () => {
        const foreign = await partnerOf('Foreign', '3');
        f.state.scope = { kind: 'department', administratorId: 2, teamManagerIds: [] };
        const [row] = await f.dataSource.query(
            'SELECT "counterpartyId" FROM partner_counterparty WHERE "partnerId" = $1',
            [foreign],
        );
        expect(await ids(true)).toContain(row.counterpartyId);
        expect(await ids(false)).not.toContain(row.counterpartyId);
    });
});
