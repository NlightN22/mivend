import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { dropTestSchema } from 'shared';
import type { RequestContext, TransactionalConnection } from '@vendure/core';

import { CounterpartyPartnerLookupService } from '../../counterparty-partner-lookup.service';
import { setOwner } from './partner-owner-kit';
import { createPartnerFixture, type PartnerFixture } from './partner-fixture';

// Real Postgres: which partner a territory row may name for its counterparty.
let f: PartnerFixture;
let lookup: CounterpartyPartnerLookupService;

beforeAll(async () => {
    f = await createPartnerFixture('partners_cp_lookup');
    const connection = {
        getRepository: (_ctx: unknown, entity: string) => f.dataSource.getRepository(entity),
    } as unknown as TransactionalConnection;
    lookup = new CounterpartyPartnerLookupService(connection, f.scopes, f.read);
});
beforeEach(async () => {
    await f.reset();
});
afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

async function held(name: string, owner: string): Promise<{ partner: number; cp: number }> {
    const cp = await f.counterparty(`${name} trading`);
    const created = await f.write.create(f.ctx, {
        counterpartyId: String(cp),
        name,
        responsibleAdministratorId: '1',
    });
    await setOwner(f.dataSource, Number(created.id), owner);
    return { partner: Number(created.id), cp };
}
const namesOf = async (ids: number[], ctx = f.ctx): Promise<Record<number, string>> =>
    Object.fromEntries(
        [...(await lookup.visiblePartnersOf(ctx, ids))].map(([id, p]) => [id, p.name]),
    );

describe('partner of a counterparty row', () => {
    it('names only the partners inside the partner scope, and nothing for an empty scope', async () => {
        const own = await held('Own', '2');
        const other = await held('Other', '3');
        const free = await f.counterparty('Free');
        const ids = [own.cp, other.cp, free];
        expect(await namesOf(ids)).toEqual({ [own.cp]: 'Own', [other.cp]: 'Other' });
        f.state.scope = { kind: 'own', administratorId: 2 };
        expect(await namesOf(ids)).toEqual({ [own.cp]: 'Own' });
        f.state.scope = { kind: 'own' };
        expect(await namesOf(ids)).toEqual({});
    });

    it('names nothing without the partner right', async () => {
        const own = await held('Own', '2');
        const denied = { ...f.ctx, userHasPermissions: () => false } as unknown as RequestContext;
        expect(await namesOf([own.cp], denied)).toEqual({});
    });

    it('ignores a closed link', async () => {
        const made = await held('Closed', '2');
        await f.dataSource.query(
            `UPDATE partner_counterparty SET "validTo" = CURRENT_DATE WHERE "partnerId" = $1`,
            [made.partner],
        );
        expect(await namesOf([made.cp])).toEqual({});
    });
});
