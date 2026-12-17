import type { RequestContext } from '@vendure/core';
import { describe, expect, it } from 'vitest';

import type { AdministratorDirectory } from '../../administrator-directory';
import { TERRITORY_ERROR_CODES } from '../../territory-errors';
import type { TerritoryScopeService } from '../../territory-scope.service';
import { TerritoryWriteService } from '../../territory-write.service';

type Row = Record<string, unknown>;

// The head (1) leads administrator 10; ids arrive from the API as numbers.
function setup(): { write: TerritoryWriteService; saved: Row[] } {
    const saved: Row[] = [];
    const repository = {
        findOneBy: async (where: Row) => ('erpId' in where ? { erpId: 'dept-1' } : null),
        findOne: async () => ({ id: 3, active: true }),
        find: async () => [],
        query: async () => [],
        save: async (row: Row) => {
            saved.push(row);
            return Object.assign(row, { id: 5 });
        },
    };
    const connection = {
        getRepository: () => repository,
        withTransaction: (ctx: unknown, work: (txCtx: unknown) => unknown) => work(ctx),
    };
    const scopes = {
        resolve: async () => ({
            kind: 'team',
            administratorId: '1',
            teamAdministratorIds: ['1', '10'],
            teamErpIds: [],
        }),
    };
    const directory = {
        departmentOf: async () => null,
        candidates: async (_ctx: unknown, _team: unknown, id: string) => [{ id, name: 'n' }],
    };
    const write = new TerritoryWriteService(
        connection as never,
        scopes as unknown as TerritoryScopeService,
        directory as unknown as AdministratorDirectory,
        { today: () => '2026-01-01' } as never,
        { heldBy: async () => [] } as never,
    );
    return { write, saved };
}

const input = { name: 'T', departmentErpId: 'dept-1', channelId: '3' };
const ctx = { userHasPermissions: () => true } as unknown as RequestContext;

describe('createTerritory with decoded (numeric) ids', () => {
    it('accepts a subordinate as head and assignee and stores string ids', async () => {
        const { write, saved } = setup();
        await write.create(ctx, { ...input, headAdministratorId: 1, assigneeAdministratorId: 10 });
        expect(saved[0]).toMatchObject({ headAdministratorId: '1' });
        expect(saved[1]).toMatchObject({ administratorId: '10' });
    });

    it('still refuses an assignee outside the team, with a stable code', async () => {
        const { write } = setup();
        await expect(
            write.create(ctx, { ...input, assigneeAdministratorId: 12 }),
        ).rejects.toMatchObject({ extensions: { code: TERRITORY_ERROR_CODES.notInTeam } });
    });
});
