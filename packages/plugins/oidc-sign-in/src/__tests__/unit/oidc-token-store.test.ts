import { describe, expect, it, vi } from 'vitest';

import { OidcSessionTokenStoreService } from '../../oidc-session-token-store.service';
import { openToken, parseTokenKey } from '../../oidc-token-crypto';

const KEY_B64 = Buffer.alloc(32, 7).toString('base64');
const TOKENS = {
    accessToken: 'plain-access',
    expiresInSeconds: 300,
    refreshToken: 'plain-refresh',
};

function store(key: string | undefined): {
    service: OidcSessionTokenStoreService;
    params: unknown[][];
} {
    const params: unknown[][] = [];
    const connection = {
        getRepository: () => ({
            query: vi.fn(async (_sql: string, p: unknown[]) => {
                params.push(p);
                return [];
            }),
        }),
    };
    const service = new OidcSessionTokenStoreService(
        connection as never,
        {
            tokenEncryptionKey: key,
        } as never,
    );
    return { service, params };
}

describe('OidcSessionTokenStoreService token protection', () => {
    it('stores the access and refresh tokens only sealed', async () => {
        const { service, params } = store(KEY_B64);
        await service.save({} as never, 5, 'id-token', TOKENS);
        const [, , , access, , refresh] = params[0] as string[];
        expect(access).not.toContain('plain-access');
        expect(refresh).not.toContain('plain-refresh');
        const key = parseTokenKey(KEY_B64);
        expect(openToken(key, access)).toBe('plain-access');
        expect(openToken(key, refresh)).toBe('plain-refresh');
    });

    it('stores no access or refresh token without a key', async () => {
        const { service, params } = store(undefined);
        await service.save({} as never, 5, 'id-token', TOKENS);
        const [, , , access, , refresh] = params[0] as unknown[];
        expect(access).toBeNull();
        expect(refresh).toBeNull();
        expect(JSON.stringify(params)).not.toContain('plain-');
    });
});
