import { describe, expect, it, vi } from 'vitest';
import type { RequestContext } from '@vendure/core';

import { GrantedDiscountReadService } from '../../granted-discount-read.service';

function setup(): { query: ReturnType<typeof vi.fn>; service: GrantedDiscountReadService } {
    const query = vi.fn().mockResolvedValue([]);
    const connection = { getRepository: () => ({ query }) };
    return { query, service: new GrantedDiscountReadService(connection as never) };
}
const ctxOf = (activeUserId: unknown): RequestContext =>
    ({ activeUserId, languageCode: 'en' }) as unknown as RequestContext;

describe('GrantedDiscountReadService.forOrder', () => {
    it('answers empty without reading when nobody is signed in', async () => {
        const { query, service } = setup();
        expect(await service.forOrder(ctxOf(undefined), '1')).toEqual([]);
        expect(query).not.toHaveBeenCalled();
    });

    it.each(['0', '-1', 'abc', '1; DROP', '99999999999'])(
        'answers empty for a malformed order id %s',
        async id => {
            const { query, service } = setup();
            expect(await service.forOrder(ctxOf(5), id)).toEqual([]);
            expect(query).not.toHaveBeenCalled();
        },
    );

    it('scopes the read by order id, signed-in user and language, bounded to 501 rows', async () => {
        const { query, service } = setup();
        await service.forOrder(ctxOf(5), '7');
        const [sql, params] = query.mock.calls[0];
        expect(params).toEqual(['7', '5', 'en']);
        expect(sql).toMatch(/LIMIT 501$/);
        expect(sql).not.toMatch(/condition/i);
    });
});
