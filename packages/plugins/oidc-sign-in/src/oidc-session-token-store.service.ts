import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery } from 'shared';

import { openToken, parseTokenKey, sealToken } from './oidc-token-crypto';
import { OIDC_PLUGIN_OPTIONS, OIDC_STRATEGY_NAME } from './oidc.types';
import type { OidcPluginOptions, OidcTokens } from './oidc.types';

const LIVE_OIDC_SESSION = `SELECT 1 FROM session s WHERE s."userId" = t."userId"
    AND s."authenticationStrategy" = '${OIDC_STRATEGY_NAME}' AND s.invalidated = false AND s.expires > now()`;

export interface StoredAccess {
    accessToken: string | null;
    accessTokenExpiresAt: Date | null;
    refreshToken: string | null;
    sealedRefreshToken: string | null;
}

// Tokens never leave this service except to their own administrator: the ID token as the id_token_hint of the caller's own
// sign-out, the access token to the caller's own browser.
@Injectable()
export class OidcSessionTokenStoreService {
    private readonly key: Buffer | null;

    constructor(
        private connection: TransactionalConnection,
        @Inject(OIDC_PLUGIN_OPTIONS) options: OidcPluginOptions | null = null,
    ) {
        this.key = options?.tokenEncryptionKey ? parseTokenKey(options.tokenEncryptionKey) : null;
    }

    private query<T>(ctx: RequestContext, sql: string, params: unknown[]): Promise<T> {
        return ctxQuery<T>(this.connection, ctx, sql, params);
    }

    async save(
        ctx: RequestContext,
        userId: number,
        idToken: string,
        tokens: OidcTokens | null = null,
    ): Promise<void> {
        const kept = this.key ? tokens : null;
        await this.query(
            ctx,
            `INSERT INTO oidc_session_token (uuid, "userId", "idToken", "accessToken", "accessTokenExpiresAt", "refreshToken")
             VALUES ($1, $2, $3, $4, now() + make_interval(secs => $5::int), $6)
             ON CONFLICT ("userId") DO UPDATE SET "idToken" = EXCLUDED."idToken",
             "accessToken" = EXCLUDED."accessToken", "accessTokenExpiresAt" = EXCLUDED."accessTokenExpiresAt",
             "refreshToken" = EXCLUDED."refreshToken", "updatedAt" = now()`,
            [
                randomUUID(),
                userId,
                idToken,
                this.seal(kept?.accessToken),
                kept?.expiresInSeconds ?? 0,
                this.seal(kept?.refreshToken),
            ],
        );
    }

    async isOwnProviderSession(
        ctx: RequestContext,
        userId: number,
        sessionToken: string,
    ): Promise<boolean> {
        const own = await this.query<unknown[]>(
            ctx,
            `SELECT 1 FROM session WHERE token = $1 AND "userId" = $2
             AND "authenticationStrategy" = '${OIDC_STRATEGY_NAME}' AND invalidated = false`,
            [sessionToken, userId],
        );
        return own.length > 0;
    }

    private seal(plain: string | null | undefined): string | null {
        return plain && this.key ? sealToken(this.key, plain) : null;
    }

    private open(sealed: string | null): string | null {
        return sealed && this.key ? openToken(this.key, sealed) : null;
    }

    async readAccess(ctx: RequestContext, userId: number): Promise<StoredAccess | null> {
        const rows = await this.query<
            Array<{
                accessToken: string | null;
                accessTokenExpiresAt: Date | null;
                refreshToken: string | null;
            }>
        >(
            ctx,
            `SELECT "accessToken", "accessTokenExpiresAt", "refreshToken" FROM oidc_session_token WHERE "userId" = $1`,
            [userId],
        );
        const row = rows[0];
        if (!row) return null;
        return {
            accessToken: this.open(row.accessToken),
            accessTokenExpiresAt: row.accessTokenExpiresAt,
            refreshToken: this.open(row.refreshToken),
            sealedRefreshToken: row.refreshToken,
        };
    }

    // Compare-and-set on the sealed refresh token the caller read, a second guard behind the per-user lock.
    async replaceAccess(
        ctx: RequestContext,
        userId: number,
        usedSealedRefreshToken: string,
        tokens: OidcTokens,
    ): Promise<boolean> {
        const rows = await this.query<Array<{ n: number }>>(
            ctx,
            `WITH u AS (
                UPDATE oidc_session_token SET "accessToken" = $3,
                "accessTokenExpiresAt" = now() + make_interval(secs => $4::int),
                "refreshToken" = $5, "updatedAt" = now()
                WHERE "userId" = $1 AND "refreshToken" = $2 RETURNING id
            ) SELECT count(*)::int AS n FROM u`,
            [
                userId,
                usedSealedRefreshToken,
                this.seal(tokens.accessToken),
                tokens.expiresInSeconds,
                this.seal(tokens.refreshToken),
            ],
        );
        return (rows[0]?.n ?? 0) > 0;
    }

    async clearAccess(ctx: RequestContext, userId: number): Promise<void> {
        await this.query(
            ctx,
            `UPDATE oidc_session_token SET "accessToken" = NULL, "accessTokenExpiresAt" = NULL, "refreshToken" = NULL,
             "updatedAt" = now() WHERE "userId" = $1`,
            [userId],
        );
    }

    // Null when the session was not opened through the provider. The token row is dropped once
    // no other live provider session of the administrator remains.
    async takeForSession(
        ctx: RequestContext,
        userId: number,
        sessionToken: string,
    ): Promise<{ idToken: string } | null> {
        if (!(await this.isOwnProviderSession(ctx, userId, sessionToken))) return null;
        const rows = await this.query<Array<{ idToken: string }>>(
            ctx,
            `WITH gone AS (
                DELETE FROM oidc_session_token t WHERE t."userId" = $1
                AND t."updatedAt" < now() - interval '2 minutes'
                AND NOT EXISTS (${LIVE_OIDC_SESSION} AND s.token <> $2) RETURNING t."idToken"
            ) SELECT * FROM gone`,
            [userId, sessionToken],
        );
        if (rows[0]) return rows[0];
        const kept = await this.query<Array<{ idToken: string }>>(
            ctx,
            `SELECT "idToken" FROM oidc_session_token WHERE "userId" = $1`,
            [userId],
        );
        return kept[0] ?? null;
    }

    // The grace period keeps a token saved just before its session is opened.
    async deleteOrphans(ctx: RequestContext): Promise<number> {
        const rows = await this.query<Array<{ n: number }>>(
            ctx,
            `WITH d AS (
                DELETE FROM oidc_session_token t WHERE t."updatedAt" < now() - interval '1 hour'
                AND NOT EXISTS (${LIVE_OIDC_SESSION}) RETURNING t.id
            ) SELECT count(*)::int AS n FROM d`,
            [],
        );
        return rows[0]?.n ?? 0;
    }
}
