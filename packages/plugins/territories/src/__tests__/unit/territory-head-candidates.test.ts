import { ForbiddenError, type RequestContext } from '@vendure/core';
import { describe, expect, it, vi } from 'vitest';

import type { AdministratorDirectory } from '../../administrator-directory';
import type { TerritoryScopeService } from '../../territory-scope.service';
import { TerritoryWriteService } from '../../territory-write.service';
import type { TerritoryScope } from '../../types';

function setup(scope: Partial<TerritoryScope>) {
    const people = vi.fn(async () => []);
    const write = new TerritoryWriteService(
        {} as never,
        { resolve: async () => scope } as unknown as TerritoryScopeService,
        { people } as unknown as AdministratorDirectory,
        {} as never,
        {} as never,
    );
    return { write, people };
}

const ctx = {} as RequestContext;

describe('headCandidates', () => {
    it('is forbidden for the own scope and reads nobody', async () => {
        const { write, people } = setup({ kind: 'own', teamAdministratorIds: null });
        await expect(write.headCandidates(ctx)).rejects.toThrow(ForbiddenError);
        expect(people).not.toHaveBeenCalled();
    });

    it('asks for exactly the team ids under the team scope', async () => {
        const { write, people } = setup({ kind: 'team', teamAdministratorIds: ['1', '10'] });
        await write.headCandidates(ctx);
        expect(people.mock.calls).toEqual([[ctx, ['1', '10']]]);
    });
});
