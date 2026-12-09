import { describe, expect, it, inject } from 'vitest';

import { admin, customerToken, DENIED, staffToken } from '../harness/actors';
import { gql } from '../harness/graphql';

// The provider token of an administrator is handed out only to that administrator's own provider session.
const WORK_ACCESS = `{ workAccess { accessToken expiresAt apiBaseUrl source hubBaseUrl } }`;

describe('workAccess', () => {
    it('is refused without a session', async () => {
        const result = await gql(inject('accessBaseUrl'), 'admin-api', WORK_ACCESS);
        expect(result.errors.join()).toMatch(DENIED);
    });

    it.each(['superadmin', 'manager-a', 'head-a'] as const)(
        'gives a password session of %s no token',
        async actor => {
            const result = await admin<{ workAccess: unknown }>(
                await staffToken(actor),
                WORK_ACCESS,
            );
            expect(result.errors).toEqual([]);
            expect(result.data?.workAccess).toBeNull();
        },
    );

    it('gives a customer session no token: the lookup is keyed on the session token, not the user id', async () => {
        const result = await admin<{ workAccess: unknown }>(
            await customerToken('customer-a'),
            WORK_ACCESS,
        );
        expect(result.data?.workAccess ?? null).toBeNull();
    });
});
