import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { Territory } from '@mivend/plugin-territories';
import { ctxQueryBounded } from 'shared';

import { MAX_RANGE_ROWS } from './territory-range-rows.service';

interface MemberRecord {
    erpId: string;
    from: string;
    to: string | null;
}

// The customers a primary territory held on given days; the primary members of the territory, nothing is cut by the viewer here.
@Injectable()
export class CountFactMembersService {
    constructor(private readonly connection: TransactionalConnection) {}

    // Null when the territory is gone or not primary; a product territory counts a range, which a count cannot say.
    async onDays(
        ctx: RequestContext,
        territoryId: number,
        days: readonly string[],
    ): Promise<Map<string, string[]> | null> {
        const territory = await this.connection
            .getRepository(ctx, Territory)
            .findOneBy({ id: territoryId });
        if (!territory || territory.type !== 'primary' || days.length === 0) return null;
        const sorted = [...days].sort();
        const records = await ctxQueryBounded<MemberRecord>(
            this.connection,
            ctx,
            `SELECT c."erpId" AS "erpId", m."validFrom"::text AS "from", m."validTo"::text AS "to"
             FROM "territory_member" m JOIN "counterparty" c ON c."id" = m."counterpartyId"
             WHERE m."territoryId" = $1 AND m."kind" = 'primary' AND c."erpId" IS NOT NULL
               AND m."validFrom" <= $3::date AND (m."validTo" IS NULL OR m."validTo" > $2::date)
               AND (m."validTo" IS NULL OR m."validTo" > m."validFrom")`,
            [territoryId, sorted[0], sorted[sorted.length - 1]],
            MAX_RANGE_ROWS,
        );
        return new Map(
            sorted.map(day => [
                day,
                [
                    ...new Set(
                        records
                            .filter(r => r.from <= day && (r.to === null || r.to > day))
                            .map(r => r.erpId),
                    ),
                ].sort(),
            ]),
        );
    }
}
