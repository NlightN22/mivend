import { describe, expect, it, vi } from 'vitest';
import type { RequestContext } from '@vendure/core';

import { OidcSignInService } from '../../oidc-sign-in.service';
import type { OidcTokens } from '../../oidc.types';

interface Row {
    accessToken: string | null;
    accessTokenExpiresAt: Date | null;
    refreshToken: string | null;
    sealedRefreshToken: string | null;
}

const ctx = {
    apiType: 'admin',
    activeUserId: 5,
    session: { token: 't1' },
} as unknown as RequestContext;
const future = (): Date => new Date(Date.now() + 10 * 60_000);

function build(initial: Row, refreshAnswer: OidcTokens | null) {
    let row: Row | null = { ...initial };
    let tail: Promise<void> = Promise.resolve();
    const refresh = vi.fn(async () => {
        await new Promise(done => setTimeout(done, 10));
        return refreshAnswer;
    });
    const tokens = {
        isOwnProviderSession: async () => true,
        readAccess: async () => (row ? { ...row } : null),
        replaceAccess: vi.fn(async (_c: unknown, _u: number, used: string, next: OidcTokens) => {
            if (row?.sealedRefreshToken !== used) return false;
            row = {
                accessToken: next.accessToken,
                accessTokenExpiresAt: future(),
                refreshToken: next.refreshToken,
                sealedRefreshToken: `sealed-${next.refreshToken}`,
            };
            return true;
        }),
        clearAccess: vi.fn(async () => {
            row = {
                accessToken: null,
                accessTokenExpiresAt: null,
                refreshToken: null,
                sealedRefreshToken: null,
            };
        }),
    };
    const connection = {
        withTransaction: async (_c: unknown, work: (tx: unknown) => Promise<unknown>) => {
            let release!: () => void;
            const mine = new Promise<void>(r => (release = r));
            const previous = tail;
            tail = mine;
            const tx = { apiType: 'admin', waitForLock: () => previous };
            try {
                return await work(tx);
            } finally {
                release();
            }
        },
        getRepository: (tx: { waitForLock: () => Promise<void> }) => ({
            query: async (sql: string) => {
                if (sql.includes('pg_advisory_xact_lock')) await tx.waitForLock();
                return [{ previous: '0' }];
            },
        }),
    };
    const provider = {
        workConfig: {
            workApiBaseUrl: 'https://work.example.com',
            workSource: 'mivend',
            hubBaseUrl: null,
        },
        refresh,
    };
    const service = new OidcSignInService(
        provider as never,
        {} as never,
        tokens as never,
        {} as never,
        {} as never,
        {} as never,
        {} as never,
        connection as never,
    );
    return { service, refresh, tokens, row: () => row };
}

const STALE: Row = {
    accessToken: 'old',
    accessTokenExpiresAt: new Date(Date.now() - 60_000),
    refreshToken: 'rt',
    sealedRefreshToken: 'sealed-rt',
};
const RENEWED: OidcTokens = { accessToken: 'new', expiresInSeconds: 300, refreshToken: 'rt2' };

describe('OidcSignInService.workAccess', () => {
    it('returns a valid stored token without touching the provider', async () => {
        const b = build({ ...STALE, accessToken: 'ok', accessTokenExpiresAt: future() }, null);
        expect((await b.service.workAccess(ctx))?.accessToken).toBe('ok');
        expect(b.refresh).not.toHaveBeenCalled();
    });

    it('renews an expired token once for many parallel calls', async () => {
        const b = build(STALE, RENEWED);
        const answers = await Promise.all(
            Array.from({ length: 8 }, () => b.service.workAccess(ctx)),
        );
        expect(b.refresh).toHaveBeenCalledTimes(1);
        expect(answers.map(a => a?.accessToken)).toEqual(Array(8).fill('new'));
    });

    it('clears the stored tokens when the provider refuses, so the next load does not call it again', async () => {
        const b = build(STALE, null);
        expect(await b.service.workAccess(ctx)).toBeNull();
        expect(b.tokens.clearAccess).toHaveBeenCalledTimes(1);
        expect(await b.service.workAccess(ctx)).toBeNull();
        expect(b.refresh).toHaveBeenCalledTimes(1);
    });

    it('is null for an expired token with no refresh token', async () => {
        const b = build({ ...STALE, refreshToken: null, sealedRefreshToken: null }, RENEWED);
        expect(await b.service.workAccess(ctx)).toBeNull();
        expect(b.refresh).not.toHaveBeenCalled();
    });

    it('is null when the feature is off or the session is not the provider one', async () => {
        const off = build(STALE, RENEWED);
        (off.service as unknown as { provider: { workConfig: unknown } }).provider.workConfig = {
            workApiBaseUrl: undefined,
            workSource: 'mivend',
            hubBaseUrl: null,
        };
        expect(await off.service.workAccess(ctx)).toBeNull();
        const local = build(STALE, RENEWED);
        local.tokens.isOwnProviderSession = async () => false;
        expect(await local.service.workAccess(ctx)).toBeNull();
        expect(await local.service.workAccess({ apiType: 'admin' } as RequestContext)).toBeNull();
    });
});
