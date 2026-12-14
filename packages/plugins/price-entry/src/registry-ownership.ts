import type { RequestContext } from '@vendure/core';
import type { ObjectLiteral, SelectQueryBuilder } from 'typeorm';
import { ownershipOwnerIds, type AccessScopeService } from '@mivend/plugin-access-control';
import { ownershipClause } from 'shared';

// The responsible of special terms and marketing activities is the initiator of the registry entry (alias `entry`);
// entries without one (from the ERP) show only under "all available".
export async function narrowByOwnership<T extends ObjectLiteral>(
    accessScope: AccessScopeService,
    ctx: RequestContext,
    qb: SelectQueryBuilder<T>,
    ownership: string | null | undefined,
): Promise<void> {
    const owners = await ownershipOwnerIds(accessScope, ctx, ownership);
    const clause = ownershipClause('"entry"."initiatorAdministratorId"', owners);
    if (clause) qb.andWhere(clause.sql, clause.params);
}
