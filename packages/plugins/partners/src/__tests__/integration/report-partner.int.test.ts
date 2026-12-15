import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { dropTestSchema } from 'shared';
import type { TransactionalConnection } from '@vendure/core';
import { ReportPartnerPort } from '@mivend/plugin-analytics';

import { CounterpartyPartnerLookupService } from '../../counterparty-partner-lookup.service';
import { ReportPartnerAdapter } from '../../report-partner.adapter';
import { setOwner } from './partner-owner-kit';
import { createPartnerFixture, type PartnerFixture } from './partner-fixture';

// Real Postgres: the partner members and the partner of a counterparty for the discounts report, inside the partner scope.
let f: PartnerFixture;
let adapter: ReportPartnerAdapter;

beforeAll(async () => {
    f = await createPartnerFixture('partners_report_partner');
    const connection = {
        getRepository: (_ctx: unknown, entity: string) => f.dataSource.getRepository(entity),
    } as unknown as TransactionalConnection;
    const lookup = new CounterpartyPartnerLookupService(connection, f.scopes, f.read);
    adapter = new ReportPartnerAdapter(connection, f.read, lookup, new ReportPartnerPort());
});
beforeEach(async () => {
    await f.reset();
});
afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

async function held(name: string, owner: string): Promise<{ partner: string; erpId: string }> {
    const cp = await f.counterparty(`${name} trading`);
    const created = await f.write.create(f.ctx, {
        counterpartyId: String(cp),
        name,
        responsibleAdministratorId: '1',
    });
    await setOwner(f.dataSource, Number(created.id), owner);
    const [row] = await f.dataSource.query(`SELECT "erpId" FROM counterparty WHERE id = $1`, [cp]);
    return { partner: String(created.id), erpId: row.erpId };
}

describe('report partner source', () => {
    it('lists the members of a visible partner and nothing for a partner outside the scope', async () => {
        const own = await held('Own', '2');
        const other = await held('Other', '3');
        expect(await adapter.membersOf(f.ctx, [own.partner, other.partner])).toEqual(
            expect.arrayContaining([own.erpId, other.erpId]),
        );

        f.state.scope = { kind: 'own', administratorId: 2 };
        const members = await adapter.membersOf(f.ctx, [own.partner, other.partner]);
        expect(members).toEqual([own.erpId]);
        expect(members).not.toContain(other.erpId);

        f.state.scope = { kind: 'own' };
        expect(await adapter.membersOf(f.ctx, [own.partner])).toEqual([]);
    });

    it('ignores ids that are not partner ids', async () => {
        expect(await adapter.membersOf(f.ctx, ['abc', '999999'])).toEqual([]);
    });

    it('names the partner of a counterparty only inside the scope', async () => {
        const own = await held('Own', '2');
        const other = await held('Other', '3');
        f.state.scope = { kind: 'own', administratorId: 2 };

        const found = await adapter.partnersOf(f.ctx, [own.erpId, other.erpId, 'unknown']);

        expect([...found.keys()]).toEqual([own.erpId]);
        expect(found.get(own.erpId)).toEqual({ id: own.partner, name: 'Own' });
    });
});
