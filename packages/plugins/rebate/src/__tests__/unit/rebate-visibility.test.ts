import { describe, expect, it } from 'vitest';
import { ForbiddenError } from '@vendure/core';

import { RebateVisibilityService } from '../../rebate-visibility.service';

type Scope = { kind: 'all' | 'linked' | 'own' };

const VISIBLE = { sql: 'SELECT 1', params: {} };

// The partner condition itself runs in SQL (register int tests); here the connection answers whether a row matched.
function service(scope: Scope, team: string[], matches: boolean) {
    const accessScope = {
        resolvePartnerScope: async () => scope,
        myTeamAdministratorIds: async () => team,
    };
    const connection = { getRepository: () => ({ query: async () => (matches ? [{}] : []) }) };
    const counterparties = { visibleIdsSql: async () => VISIBLE };
    return new RebateVisibilityService(
        connection as never,
        accessScope as never,
        counterparties as never,
    );
}

const ctx = {} as never;
const refused = (work: Promise<unknown>) => expect(work).rejects.toBeInstanceOf(ForbiddenError);

describe('who may work with a partner settlement', () => {
    it('lets a matching team, a matching linked user and the whole-company scope through', async () => {
        await service({ kind: 'own' }, ['7', '8'], true).assertPartner(ctx, 'p-1');
        await service({ kind: 'linked' }, [], true).assertPartner(ctx, 'p-1');
        await service({ kind: 'all' }, [], false).assertPartner(ctx, 'p-1');
    });

    it('refuses a partner the condition does not match, an empty team and no partner', async () => {
        await refused(service({ kind: 'own' }, ['7'], false).assertPartner(ctx, 'p-1'));
        await refused(service({ kind: 'linked' }, [], false).assertPartner(ctx, 'p-1'));
        await refused(service({ kind: 'own' }, [], true).assertPartner(ctx, 'p-1'));
        await refused(service({ kind: 'own' }, ['8'], true).assertPartner(ctx, null));
        await refused(service({ kind: 'linked' }, [], true).assertPartner(ctx, null));
    });

    it('narrows the registry switch to the team and never widens it', async () => {
        const own = service({ kind: 'own' }, ['7', '8'], true);
        expect(await own.narrow(ctx, null)).toEqual({ owners: ['7', '8'] });
        expect(await own.narrow(ctx, ['8', '9'])).toEqual({ owners: ['8'] });
        expect(await service({ kind: 'all' }, [], true).narrow(ctx, null)).toEqual({
            owners: null,
        });
    });

    it('keeps the linked reach together with the switch', async () => {
        const linked = service({ kind: 'linked' }, [], true);
        expect(await linked.narrow(ctx, null)).toEqual({
            owners: null,
            linked: { visible: VISIBLE },
        });
        expect(await linked.narrow(ctx, ['3'])).toEqual({
            owners: ['3'],
            linked: { visible: VISIBLE },
        });
    });
});
