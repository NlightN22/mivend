import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQueryBounded } from 'shared';

const SUPER_ADMIN_ROLE = '__super_admin_role__';

export async function callerRoleCodes(
    connection: TransactionalConnection,
    ctx: RequestContext,
): Promise<Set<string>> {
    const rows = await ctxQueryBounded<{ code: string }>(
        connection,
        ctx,
        `SELECT r.code FROM user_roles_role u JOIN role r ON r.id = u."roleId" WHERE u."userId" = $1`,
        [ctx.activeUserId ?? null],
        500,
    );
    return new Set(rows.map(r => r.code));
}

// A template that names no role is open to everyone who may create the document.
export const rolesAllow = (allowed: string[], held: Set<string>): boolean =>
    allowed.length === 0 || held.has(SUPER_ADMIN_ROLE) || allowed.some(code => held.has(code));

export async function mayUseTemplate(
    connection: TransactionalConnection,
    ctx: RequestContext,
    allowed: string[],
): Promise<boolean> {
    return allowed.length === 0 || rolesAllow(allowed, await callerRoleCodes(connection, ctx));
}
