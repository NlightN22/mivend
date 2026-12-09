import { Injectable } from '@nestjs/common';
import {
    ConfigService,
    Logger,
    RequestContext,
    TransactionalConnection,
    User,
    UserService,
} from '@vendure/core';
import { SignInThrottleService } from '@mivend/plugin-sign-in-protection';
import { withAggregateLock } from 'shared';

import { randomToken } from './oidc-crypto';
import { OidcIdentityService } from './oidc-identity.service';
import { OidcProviderService } from './oidc-provider.service';
import { OidcRequestStoreService } from './oidc-request-store.service';
import { OidcSessionTokenStoreService } from './oidc-session-token-store.service';
import type { StoredAccess } from './oidc-session-token-store.service';
import { loggerCtx } from './oidc.types';
import type { OidcClaims, OidcSignInResult, WorkAccess } from './oidc.types';

const EXPIRY_MARGIN_MS = 30_000;
const REFRESH_LOCK_TIMEOUT_MS = 30_000;

// The provider decides its own factors (docs/access-control.md), so no local second step is asked here.
@Injectable()
export class OidcSignInService {
    constructor(
        private provider: OidcProviderService,
        private requests: OidcRequestStoreService,
        private tokens: OidcSessionTokenStoreService,
        private identity: OidcIdentityService,
        private throttle: SignInThrottleService,
        private users: UserService,
        private configService: ConfigService,
        private connection: TransactionalConnection,
    ) {}

    async start(ctx: RequestContext): Promise<string> {
        const nonce = randomToken();
        const verifier = randomToken();
        const state = await this.requests.create(ctx, nonce, verifier);
        if (!state) {
            Logger.warn('OIDC sign-in start refused: too many pending requests', loggerCtx);
            throw new Error('OIDC sign-in is unavailable');
        }
        return this.provider.authorizationUrl(state, nonce, verifier);
    }

    // Only the provider's own unverified e-mail is told apart; a wrong state and an unknown account stay one FAILED.
    // The provider is called between two short transactions, never inside one.
    async complete(ctx: RequestContext, code: string, state: string): Promise<OidcSignInResult> {
        const request = await this.connection.withTransaction(ctx, tx =>
            this.requests.beginExchange(tx, state),
        );
        if (!request) return 'FAILED';
        const claims = await this.provider.exchange(code, request.codeVerifier, request.nonce);
        if (claims === 'EMAIL_NOT_VERIFIED') return claims;
        if (!claims) return 'FAILED';
        const linked = await this.connection.withTransaction(ctx, tx =>
            this.link(tx, request.id, claims),
        );
        return linked ? 'OK' : 'FAILED';
    }

    private async link(
        ctx: RequestContext,
        requestId: number,
        claims: OidcClaims,
    ): Promise<boolean> {
        if (await this.throttle.isLocked(ctx, 'oidc', claims.sub)) return false;
        const userId = await this.identity.resolve(ctx, claims);
        const user = userId ? await this.users.getUserById(ctx, userId) : undefined;
        if (!user || !this.mayUseApi(user)) {
            Logger.warn('OIDC sign-in refused: no single active administrator matches', loggerCtx);
            await this.throttle.recordFailure(ctx, 'oidc', claims.sub);
            return false;
        }
        await this.throttle.reset(ctx, 'oidc', claims.sub);
        await this.tokens.save(ctx, Number(user.id), claims.idToken, claims.tokens);
        await this.requests.markVerified(ctx, requestId, String(user.id));
        return true;
    }

    // Strategy side: the verified request is claimed once.
    async claim(ctx: RequestContext, state: string): Promise<User | false> {
        const userId = await this.requests.claimVerified(ctx, state);
        if (!userId) return false;
        const user = await this.users.getUserById(ctx, userId);
        return user && this.mayUseApi(user) ? user : false;
    }

    private mayUseApi(user: User): boolean {
        return !this.configService.authOptions.requireVerification || user.verified;
    }

    // The caller's own sign-out: the provider logout URL for a provider-opened session, otherwise null.
    async providerSignOutUrl(ctx: RequestContext): Promise<string | null> {
        const sessionToken = ctx.session?.token;
        if (!ctx.activeUserId || !sessionToken) return null;
        const taken = await this.tokens.takeForSession(ctx, Number(ctx.activeUserId), sessionToken);
        return taken ? this.provider.endSessionUrl(taken.idToken) : null;
    }

    // The caller's own provider access token for the approvals service; null when the feature is off, the session was not
    // opened through the provider, or the token cannot be renewed.
    async workAccess(ctx: RequestContext): Promise<WorkAccess | null> {
        const { workApiBaseUrl, workSource, hubBaseUrl } = this.provider.workConfig;
        const sessionToken = ctx.session?.token;
        if (!workApiBaseUrl || !ctx.activeUserId || !sessionToken) return null;
        const userId = Number(ctx.activeUserId);
        if (!(await this.tokens.isOwnProviderSession(ctx, userId, sessionToken))) return null;
        const apiBaseUrl = workApiBaseUrl;
        const source = workSource;
        const fresh = (row: StoredAccess | null): WorkAccess | null =>
            row?.accessToken &&
            row.accessTokenExpiresAt &&
            row.accessTokenExpiresAt.getTime() > Date.now() + EXPIRY_MARGIN_MS
                ? {
                      accessToken: row.accessToken,
                      expiresAt: row.accessTokenExpiresAt,
                      apiBaseUrl,
                      source,
                      hubBaseUrl,
                  }
                : null;
        const current = fresh(await this.tokens.readAccess(ctx, userId));
        if (current) return current;
        // One renewal per user at a time, read again under the lock; held across the provider call on purpose.
        return withAggregateLock(
            this.connection,
            ctx,
            `oidc-refresh:${userId}`,
            async tx => {
                const stored = await this.tokens.readAccess(tx, userId);
                const renewedByOther = fresh(stored);
                if (renewedByOther || !stored?.refreshToken || !stored.sealedRefreshToken) {
                    return renewedByOther;
                }
                const renewed = await this.provider.refresh(stored.refreshToken);
                if (!renewed) {
                    await this.tokens.clearAccess(tx, userId);
                    return null;
                }
                await this.tokens.replaceAccess(tx, userId, stored.sealedRefreshToken, renewed);
                return fresh(await this.tokens.readAccess(tx, userId));
            },
            { lockTimeoutMs: REFRESH_LOCK_TIMEOUT_MS },
        );
    }
}
