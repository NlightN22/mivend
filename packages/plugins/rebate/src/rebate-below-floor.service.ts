import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQueryBounded, KEYSET_CEILING } from 'shared';

// Partners with a live rebate agreement or a joined program that allows prices below the floor (owner 2026-12-23, #529).
@Injectable()
export class RebateBelowFloorService {
    constructor(private readonly connection: TransactionalConnection) {}

    async partnersAllowing(ctx: RequestContext, partnerUuids: string[]): Promise<Set<string>> {
        if (partnerUuids.length === 0) return new Set();
        const rows = await ctxQueryBounded<{ partnerUuid: string }>(
            this.connection,
            ctx,
            `SELECT a."partnerUuid" FROM rebate_agreement a
              WHERE a."partnerUuid" = ANY($1::uuid[]) AND a."belowFloorAllowed" AND a.status IN ('active', 'suspended')
                AND a."periodFrom" <= current_date AND a."periodTo" >= current_date
             UNION
             SELECT pp."partnerUuid" FROM rebate_program g
               JOIN rebate_program_participation pp ON pp."programUuid" = g.uuid
              WHERE pp."partnerUuid" = ANY($1::uuid[]) AND pp.status = 'joined' AND g."belowFloorAllowed"
                AND g.status IN ('active', 'suspended') AND g."periodFrom" <= current_date AND g."periodTo" >= current_date`,
            [partnerUuids],
            KEYSET_CEILING,
        );
        return new Set(rows.map(r => r.partnerUuid));
    }
}
