import type { RequestContext, TransactionalConnection } from '@vendure/core';
import type { DataSource, EntityManager } from 'typeorm';

export interface TestTxContext {
    em: EntityManager;
}

// Advisory locks are database-wide while every test file owns a schema whose ids restart at 1, so parallel files
// would block each other on the same key; a lockScope (the file's schema) keeps the keys apart.
export const scopedLockKey = (scope: string, key: string): string => `${scope}|${key}`;

function scopeLockParams(sql: string, scope: string, params?: unknown[]): unknown[] | undefined {
    if (!params || !sql.includes('hashtextextended')) return params;
    return params.map(value => {
        if (typeof value === 'string') return scopedLockKey(scope, value);
        if (Array.isArray(value)) return value.map(key => scopedLockKey(scope, String(key)));
        return value;
    });
}

// Stands in for TransactionalConnection over a plain DataSource: nested withTransaction reuses
// the caller's transaction; unregistered entities get a raw query handle.
export function createTestConnection(
    dataSource: DataSource,
    options: { lockScope?: string } = {},
): TransactionalConnection {
    const connection = {
        withTransaction: (ctx: unknown, work: (ctx: TestTxContext) => Promise<unknown>) => {
            const existing = (ctx as Partial<TestTxContext>).em;
            return existing ? work({ em: existing }) : dataSource.transaction(em => work({ em }));
        },
        getRepository: (ctx: Partial<TestTxContext>, entity: unknown) => {
            const em = ctx.em ?? dataSource.manager;
            if (typeof entity === 'function' && dataSource.hasMetadata(entity)) {
                return em.getRepository(entity);
            }
            const { lockScope } = options;
            return {
                query: (sql: string, params?: unknown[]) =>
                    em.query(sql, lockScope ? scopeLockParams(sql, lockScope, params) : params),
            };
        },
    };
    return connection as unknown as TransactionalConnection;
}

export const testRequestContext = {} as RequestContext;
