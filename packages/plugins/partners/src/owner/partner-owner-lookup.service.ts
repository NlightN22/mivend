import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQueryBounded, partnerOwnerSql } from 'shared';

const ID_CEILING = 5_000;

@Injectable()
export class PartnerOwnerLookupService {
    constructor(private readonly connection: TransactionalConnection) {}

    // The effective owner of each partner as of the DB date; a partner without one maps to null.
    async ownersOf(
        ctx: RequestContext,
        partnerIds: readonly number[],
    ): Promise<Map<number, string | null>> {
        if (partnerIds.length === 0) return new Map();
        const rows = await ctxQueryBounded<{ id: number; owner: string | null }>(
            this.connection,
            ctx,
            `SELECT p."id", ${partnerOwnerSql('p."id"')} AS owner FROM "partner" p WHERE p."id" = ANY($1::int[])`,
            [partnerIds],
            ID_CEILING,
        );
        return new Map(rows.map(row => [Number(row.id), row.owner]));
    }

    async today(ctx: RequestContext): Promise<string> {
        const [row] = await ctxQueryBounded<{ day: string }>(
            this.connection,
            ctx,
            `SELECT CURRENT_DATE::text AS day`,
            [],
            1,
        );
        return row.day;
    }
}
