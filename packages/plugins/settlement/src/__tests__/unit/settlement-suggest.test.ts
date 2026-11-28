import { describe, expect, it, vi, type Mock } from 'vitest';
import type { RequestContext } from '@vendure/core';

import { SettlementSuggestService } from '../../settlement-suggest.service';

const ctx = {} as RequestContext;

function setup(
    visible: { sql: string; params: Record<string, unknown> } | null,
    rows: unknown[],
): {
    service: SettlementSuggestService;
    qb: Record<string, Mock>;
    where: [string, unknown?][];
    connection: { getRepository: Mock };
    counterparties: { visibleErpIdsSql: Mock; visibleIdsSql: Mock };
} {
    const where: [string, unknown?][] = [];
    const qb: Record<string, Mock> = {
        innerJoin: vi.fn(() => qb),
        leftJoin: vi.fn(() => qb),
        select: vi.fn(() => qb),
        andWhere: vi.fn((sql: string, params?: unknown) => (where.push([sql, params]), qb)),
        setParameters: vi.fn(() => qb),
        orderBy: vi.fn(() => qb),
        addOrderBy: vi.fn(() => qb),
        limit: vi.fn(() => qb),
        getRawMany: vi.fn(async () => rows),
    };
    const connection = {
        getRepository: vi.fn(() => ({
            createQueryBuilder: () => qb,
            manager: { createQueryBuilder: () => ({ from: () => qb }) },
        })),
    };
    const counterparties = {
        visibleErpIdsSql: vi.fn(async () => visible),
        visibleIdsSql: vi.fn(async () => visible),
    };
    const service = new SettlementSuggestService(connection as never, counterparties as never);
    return { service, qb, where, connection, counterparties };
}

describe('settlement filter suggestions', () => {
    it('lists the first values for an empty or one-character prefix, still inside the scope', async () => {
        const { service, connection, where } = setup({ sql: 'SELECT 1', params: {} }, []);
        await expect(service.suggest(ctx, 'customer', '')).resolves.toEqual([]);
        await expect(service.suggest(ctx, 'customer', 'a')).resolves.toEqual([]);
        expect(connection.getRepository).toHaveBeenCalled();
        expect(where.some(([sql]) => sql.includes('IN (SELECT 1)'))).toBe(true);
    });

    it('refuses a field that has no suggestions', async () => {
        const { service } = setup(null, []);
        await expect(service.suggest(ctx, 'counterpartyId', 'ab')).rejects.toThrow(
            'No suggestions',
        );
        await expect(service.suggest(ctx, 'organization', 'ab')).rejects.toThrow('No suggestions');
    });

    it.each(['customer', 'number'])(
        'narrows %s by the caller visible counterparties, not by anything the client sends',
        async field => {
            const { service, where } = setup(
                { sql: 'SELECT 1', params: { scopeBranch: 'b-1' } },
                [],
            );
            await service.suggest(ctx, field, 'ab');
            const scope = where.find(([sql]) => sql.includes('IN (SELECT 1)'));
            expect(scope?.[1]).toEqual({ scopeBranch: 'b-1' });
        },
    );

    it('scopes contract suggestions by the local counterparty ids', async () => {
        const { service, where, counterparties } = setup({ sql: 'SELECT 1', params: { s: 1 } }, []);
        await service.suggest(ctx, 'contract', 'ab');
        expect(counterparties.visibleIdsSql).toHaveBeenCalled();
        expect(where.some(([sql]) => sql.includes('"k"."counterpartyId" IN (SELECT 1)'))).toBe(
            true,
        );
    });

    it('adds no scope clause for a caller who sees every counterparty', async () => {
        const { service, where } = setup(null, []);
        await service.suggest(ctx, 'customer', 'ab');
        expect(where.some(([sql]) => sql.includes('erpId" IN ('))).toBe(false);
    });

    it('returns distinct values up to the clamped limit', async () => {
        const rows = [{ value: 'A-1' }, { value: 'A-1' }, { value: 'A-2' }, { value: 'A-3' }];
        const { service } = setup(null, rows);
        await expect(service.suggest(ctx, 'number', 'a-', 2)).resolves.toEqual(['A-1', 'A-2']);
    });
});
