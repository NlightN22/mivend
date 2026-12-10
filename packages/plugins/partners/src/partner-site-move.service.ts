import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { IsNull } from 'typeorm';

import { todayIso } from './date-today';
import { PartnerSite } from './entities/partner-site.entity';
import { PartnerRefusalError } from './partner-errors';
import { STRUCTURE_BATCH_MAX } from './partner-rules';

// Runs inside merge, which already holds both partner locks; every site writer takes the partner lock first.
@Injectable()
export class PartnerSiteMoveService {
    constructor(private readonly connection: TransactionalConnection) {}

    // Closes the source's open site links and opens them on the target, skipping pairs the target already holds.
    async moveAll(ctx: RequestContext, sourceId: number, targetId: number): Promise<number[]> {
        const repo = this.connection.getRepository(ctx, PartnerSite);
        const open = await repo.find({
            where: { partnerId: sourceId, validTo: IsNull() },
            order: { siteId: 'ASC' },
            take: STRUCTURE_BATCH_MAX + 1,
        });
        if (open.length > STRUCTURE_BATCH_MAX) throw new PartnerRefusalError('tooLarge');
        if (open.length === 0) return [];
        const held = new Set(
            (
                await repo.find({
                    where: { partnerId: targetId, validTo: IsNull() },
                    take: STRUCTURE_BATCH_MAX * 2,
                })
            ).map(row => row.siteId),
        );
        const day = todayIso();
        const created = open.filter(row => !held.has(row.siteId));
        for (const row of open) {
            if (row.validFrom >= day) await repo.remove(row);
            else await repo.save(Object.assign(row, { validTo: day }));
        }
        if (created.length) {
            await repo.insert(
                created.map(row => ({
                    partnerId: targetId,
                    siteId: row.siteId,
                    validFrom: day,
                    validTo: null,
                    createdByAdministratorId: row.createdByAdministratorId,
                })),
            );
        }
        return open.map(row => row.siteId);
    }
}
