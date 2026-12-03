import type { RequestContext } from '@vendure/core';
import { describe, expect, it } from 'vitest';

import { ClientProductPurchasesService } from '../../erp-documents/client-product-purchases.service';

const ctx = {} as RequestContext;
const to = new Date('2026-12-03T00:00:00Z');
const periods = [{ code: '30d', from: new Date('2026-11-03T00:00:00Z') }];

function run(failQuery: boolean): { sql: string[]; result: Promise<unknown> } {
    const sql: string[] = [];
    const query = async (text: string): Promise<unknown> => {
        sql.push(
            text.includes('current_setting')
                ? 'read'
                : text.includes('set_config')
                  ? 'set'
                  : 'query',
        );
        if (text.includes('current_setting')) return [{ previous: '0' }];
        if (text.includes('erp_sales_document') && failQuery) throw new Error('canceled');
        return [];
    };
    const connection = {
        withTransaction: (c: unknown, work: (x: unknown) => Promise<unknown>) => work(c),
        getRepository: () => ({ query }),
    };
    const service = new ClientProductPurchasesService(connection as never);
    return { sql, result: service.forProducts(ctx, 'c', ['p'], periods, to, 2_000) };
}

describe('ClientProductPurchasesService statement timeout', () => {
    it('reads the previous timeout, sets the local one, queries and restores the previous one', async () => {
        const { sql, result } = run(false);
        await result;
        expect(sql).toEqual(['read', 'set', 'query', 'set']);
    });

    it('on a failing query issues no restore: the enclosing savepoint or transaction rolls the SET LOCAL back', async () => {
        const { sql, result } = run(true);
        await expect(result).rejects.toThrow('canceled');
        expect(sql.filter(s => s === 'set')).toHaveLength(1);
    });
});
