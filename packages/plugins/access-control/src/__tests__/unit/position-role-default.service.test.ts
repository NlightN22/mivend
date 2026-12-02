import { describe, expect, it, vi } from 'vitest';
import type { RequestContext, TransactionalConnection } from '@vendure/core';

import { PositionRoleDefaultService } from '../../position-role-default.service';

const ctx = {} as unknown as RequestContext;

function build(rules: unknown[], positions: unknown[]): PositionRoleDefaultService {
    const repo = (entity: { name: string }) => ({
        find: vi.fn(async () => (entity.name === 'ErpPosition' ? positions : rules)),
    });
    const connection = { getRepository: (_c: unknown, e: { name: string }) => repo(e) };
    return new PositionRoleDefaultService(
        connection as unknown as TransactionalConnection,
        {} as never,
    );
}

describe('PositionRoleDefaultService.suggestForPositions', () => {
    const rules = [
        {
            id: 1,
            kind: 'position',
            positionErpId: 'p1',
            keyword: null,
            roleCode: 'head',
            priority: 100,
        },
        {
            id: 2,
            kind: 'keyword',
            positionErpId: null,
            keyword: 'manager',
            roleCode: 'manager',
            priority: 100,
        },
    ];
    const positions = [
        { erpId: 'p1', name: 'Manager of clients' },
        { erpId: 'p2', name: 'Senior Manager' },
        { erpId: 'p3', name: 'Driver' },
    ];

    it('resolves exact, keyword and no-match positions by their master names', async () => {
        const map = await build(rules, positions).suggestForPositions(ctx, [
            'p1',
            'p2',
            'p3',
            'p3',
        ]);
        expect(map.get('p1')).toMatchObject({ status: 'suggested', roleCode: 'head' });
        expect(map.get('p2')).toMatchObject({ status: 'suggested', roleCode: 'manager' });
        expect(map.get('p3')).toMatchObject({ status: 'none', roleCode: null });
        expect(map.size).toBe(3);
    });

    it('does not query anything for an empty list', async () => {
        expect((await build(rules, positions).suggestForPositions(ctx, [])).size).toBe(0);
    });
});
