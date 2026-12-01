import { describe, expect, it } from 'vitest';
import type { RequestContext } from '@vendure/core';

import { ManagerCardService } from '../../manager-card.service';

type Scope = Record<string, unknown>;

const open = (
    scope: Scope,
    admin: { name: string } | null,
    id = '7',
    team: string[] = [],
): Promise<string | null> => {
    const connection = {
        getRepository: () => ({ query: async () => (admin ? [admin] : []) }),
    };
    const accessScope = { resolveCounterpartyScope: async () => scope };
    const hierarchy = { team: async () => ({ administratorIds: team, erpIds: [] }) };
    const service = new ManagerCardService(
        connection as never,
        {} as never,
        accessScope as never,
        hierarchy as never,
    );
    return service.openName({} as RequestContext, id);
};

const manager = { name: 'Petr Manager' };

describe('manager card access', () => {
    it('opens the own card', async () => {
        expect(await open({ kind: 'own', administratorId: 7 }, manager)).toBe('Petr Manager');
    });

    it('hides another manager from an own-scope viewer', async () => {
        expect(await open({ kind: 'own', administratorId: 8 }, manager)).toBeNull();
    });

    it('opens a manager below the viewer in the reporting hierarchy, whatever the department', async () => {
        expect(
            await open({ kind: 'department', administratorId: 8 }, manager, '7', ['8', '7']),
        ).toBe('Petr Manager');
    });

    it('hides a manager outside the viewer team', async () => {
        expect(
            await open({ kind: 'department', administratorId: 8 }, manager, '7', ['8']),
        ).toBeNull();
    });

    it('opens a granted manager outside the viewer team', async () => {
        const scope = { kind: 'department', administratorId: 8, grantedManagerIds: ['7'] };
        expect(await open(scope, manager, '7', ['8'])).toBe('Petr Manager');
    });

    it('opens any manager for scope all', async () => {
        expect(await open({ kind: 'all' }, manager)).toBe('Petr Manager');
    });

    it('answers a deleted or missing manager like a hidden one, even for scope all', async () => {
        expect(await open({ kind: 'all' }, null)).toBeNull();
    });
});
