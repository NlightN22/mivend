import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { QueryTooLargeError } from 'shared';

export const ORGANIZATIONS_PER_CALL = 3;
// Groups run serially inside one logical call; this bounds the serial calls of a read.
export const MAX_ORGANIZATION_GROUPS = 12;

export const chunkIds = (ids: readonly string[], size: number): string[][] => {
    const parts: string[][] = [];
    for (let i = 0; i < ids.length; i += size) parts.push(ids.slice(i, i + size));
    return parts;
};

// A sales-basis call without organizations scans them all and exceeds the service's limits, so it goes in small organization groups.
@Injectable()
export class OrganizationSplitService {
    constructor(private readonly connection: TransactionalConnection) {}

    // Named organizations go as one group; otherwise every organization, in groups.
    async groups(ctx: RequestContext, named: readonly string[]): Promise<string[][]> {
        if (named.length > 0) return [[...named]];
        const rows = (await this.connection
            .getRepository(ctx, 'OrganizationRequisites' as never)
            .find({
                select: ['erpId'] as never,
                order: { erpId: 'ASC' } as never,
                take: MAX_ORGANIZATION_GROUPS * ORGANIZATIONS_PER_CALL + 1,
            })) as unknown as Array<{
            erpId: string;
        }>;
        const ids = rows.map(r => r.erpId).filter(Boolean);
        if (ids.length === 0) return [[]];
        const groups = chunkIds(ids, ORGANIZATIONS_PER_CALL);
        if (groups.length > MAX_ORGANIZATION_GROUPS)
            throw new QueryTooLargeError(MAX_ORGANIZATION_GROUPS);
        return groups;
    }
}

// Each part holds different organizations, so rows with the same key add up exactly.
export async function overGroups<T>(
    groups: readonly string[][],
    call: (organizationIds: string[]) => Promise<T[]>,
): Promise<T[]> {
    const all: T[] = [];
    for (const group of groups) all.push(...(await call(group)));
    return all;
}
