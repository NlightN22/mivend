import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { PortalPartnerGate } from '@mivend/plugin-counterparty';
import { dropTestSchema } from 'shared';

import { PortalPartnerSourceService } from '../../portal-partner-source.service';
import { createPartnerFixture, type PartnerFixture } from './partner-fixture';

type Source = Parameters<PortalPartnerGate['register']>[0];

// The SQL predicate the counterparty readiness uses must say what the activation gate says.
let f: PartnerFixture;
let source: Source;

beforeAll(async () => {
    f = await createPartnerFixture('portal_partner_sql');
    const gate = { register: (s: Source) => (source = s) } as unknown as PortalPartnerGate;
    new PortalPartnerSourceService(f.connection as never, gate, f.scopes, f.read).onModuleInit();
});
beforeEach(() => f.reset());
afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

const partnerOf = async (name: string): Promise<number> =>
    Number(
        (
            await f.write.create(f.ctx, {
                counterpartyId: String(await f.counterparty(name)),
                name,
                responsibleAdministratorId: '1',
            })
        ).id,
    );

async function bySql(): Promise<number[]> {
    const rows: Array<{ id: number }> = await f.dataSource.query(
        `SELECT c.id FROM counterparty c WHERE ${source.currentPartnerSql('c')} ORDER BY c.id`,
    );
    return rows.map(r => r.id);
}

async function byGate(ids: number[]): Promise<number[]> {
    const found: number[] = [];
    for (const id of ids) {
        if (await source.hasCurrentPartner(f.ctx, id, { lock: false })) found.push(id);
    }
    return found;
}

describe('current partner predicate', () => {
    it('selects open links of live partners only, the same ids the gate accepts', async () => {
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

        const all = [member, retired, closed, lonely];
        const found = await bySql();
        expect(found).toContain(member);
        for (const id of [retired, closed, lonely]) expect(found).not.toContain(id);
        expect(await byGate(all)).toEqual(found.filter(id => all.includes(id)));
    });
});
