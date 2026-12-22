import { describe, expect, it } from 'vitest';
import { ForbiddenError } from '@vendure/core';

import { RebateVisibilityService } from '../../rebate-visibility.service';

type Scope = { kind: 'all' | 'linked' | 'own' };

function service(scope: Scope, team: string[], owner: string | null | undefined) {
    const accessScope = {
        resolvePartnerScope: async () => scope,
        myTeamAdministratorIds: async () => team,
    };
    const connection = {
        getRepository: () => ({
            query: async () => (owner === undefined ? [] : [{ owner, partnerUuid: 'p-1' }]),
        }),
    };
    return new RebateVisibilityService(connection as never, accessScope as never);
}

const ctx = {} as never;
const refused = (work: Promise<unknown>) => expect(work).rejects.toBeInstanceOf(ForbiddenError);

describe('who may work with a partner settlement', () => {
    it('lets the owner, a superior of the owner and the whole-company scope through', async () => {
        await service({ kind: 'own' }, ['7', '8'], '8').assertPartner(ctx, 'p-1');
        await service({ kind: 'own' }, ['3', '8'], '8').assertPartner(ctx, 'p-1');
        await service({ kind: 'all' }, [], null).assertPartner(ctx, 'p-1');
    });

    it('refuses a peer, the head of another subtree and a linked user', async () => {
        await refused(service({ kind: 'own' }, ['7'], '8').assertPartner(ctx, 'p-1'));
        await refused(service({ kind: 'own' }, ['1', '2'], '8').assertPartner(ctx, 'p-1'));
        await refused(service({ kind: 'linked' }, ['8'], '8').assertPartner(ctx, 'p-1'));
    });

    it('fails closed for a partner without an owner or without a partner', async () => {
        await refused(service({ kind: 'own' }, ['8'], null).assertPartner(ctx, 'p-1'));
        await refused(service({ kind: 'own' }, ['8'], '8').assertPartner(ctx, null));
    });

    it('narrows the registry switch to the team and never widens it', async () => {
        const own = service({ kind: 'own' }, ['7', '8'], '8');
        expect(await own.narrow(ctx, null)).toEqual(['7', '8']);
        expect(await own.narrow(ctx, ['8', '9'])).toEqual(['8']);
        expect(await service({ kind: 'all' }, [], null).narrow(ctx, null)).toBeNull();
        expect(await service({ kind: 'linked' }, ['8'], '8').narrow(ctx, null)).toEqual([]);
    });
});
