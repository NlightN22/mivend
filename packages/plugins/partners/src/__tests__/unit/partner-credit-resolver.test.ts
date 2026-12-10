import { ForbiddenError, type RequestContext } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';
import { describe, expect, it } from 'vitest';

import { PartnerCreditResolver } from '../../partner-credit.resolver';
import type { PartnerDto } from '../../types';

const partner = { creditLimitAmount: '1500000.00', creditTermDays: 21 } as PartnerDto;
const resolver = new PartnerCreditResolver();

function ctxWith(...held: string[]): RequestContext {
    return {
        userHasPermissions: (needed: string[]) => needed.every(p => held.includes(p)),
    } as unknown as RequestContext;
}

describe('PartnerCreditResolver', () => {
    it('returns both figures to a holder of ReadCounterpartyCredit', () => {
        const ctx = ctxWith(CustomPermission.ReadCounterpartyCredit.Permission);
        expect(resolver.creditLimitAmount(ctx, partner)).toBe('1500000.00');
        expect(resolver.creditTermDays(ctx, partner)).toBe(21);
    });

    it('returns a null figure as null, not as an error', () => {
        const ctx = ctxWith(CustomPermission.ReadCounterpartyCredit.Permission);
        const none = { creditLimitAmount: null, creditTermDays: null } as PartnerDto;
        expect(resolver.creditLimitAmount(ctx, none)).toBeNull();
        expect(resolver.creditTermDays(ctx, none)).toBeNull();
    });

    it('refuses both figures to a partner reader without the credit right', () => {
        const ctx = ctxWith(CustomPermission.ReadPartners.Permission);
        expect(() => resolver.creditLimitAmount(ctx, partner)).toThrow(ForbiddenError);
        expect(() => resolver.creditTermDays(ctx, partner)).toThrow(ForbiddenError);
    });
});
