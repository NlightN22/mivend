import { describe, expect, it } from 'vitest';
import type { RequestContext } from '@vendure/core';

import { assertPartnerListAccess } from '../../partner-list-access';

const ctxWith = (granted: string[]): RequestContext =>
    ({ userHasPermissions: (p: string[]) => p.every(x => granted.includes(x)) }) as never;

describe('assertPartnerListAccess', () => {
    it('lets plain filters and sorts through', () => {
        expect(() =>
            assertPartnerListAccess(ctxWith([]), { name: { contains: 'a' } }, { name: 'ASC' }),
        ).not.toThrow();
    });

    it('refuses a figure filter or sort without the credit right, also nested', () => {
        expect(() =>
            assertPartnerListAccess(
                ctxWith([]),
                { _or: [{ creditUsedMinor: { gt: 1 } }] },
                undefined,
            ),
        ).toThrow();
        expect(() =>
            assertPartnerListAccess(ctxWith([]), undefined, { turnover12mMinor: 'ASC' }),
        ).toThrow();
    });

    it('refuses a territory filter without the territory right', () => {
        expect(() =>
            assertPartnerListAccess(ctxWith([]), { territoryId: { in: ['1'] } }, undefined),
        ).toThrow();
    });
});
