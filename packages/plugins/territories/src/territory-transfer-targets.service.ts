import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { Department } from '@mivend/plugin-access-control';
import { clampSkip, clampTake } from 'shared';

import { Territory } from './entities/territory.entity';
import type { TransferTargetDto, TransferTargetOptions } from './transfer-types';

// The picker of a transfer lists the active territories of one channel from every department: name, department and head only.
@Injectable()
export class TerritoryTransferTargetsService {
    constructor(private readonly connection: TransactionalConnection) {}

    async list(
        ctx: RequestContext,
        channelId: number,
        options: TransferTargetOptions | null | undefined,
    ): Promise<{ items: TransferTargetDto[]; totalItems: number }> {
        const qb = this.connection
            .getRepository(ctx, Territory)
            .createQueryBuilder('t')
            .leftJoin(Department, 'd', '"d"."erpId" = "t"."departmentErpId"')
            .where(
                '"t"."channelId" = :channelId AND "t"."status" = :active AND "t"."type" = :type',
                {
                    channelId,
                    active: 'active',
                    type: options?.type === 'product' ? 'product' : 'primary',
                },
            );
        const term = options?.search?.trim();
        if (term) {
            qb.andWhere('"t"."name" ILIKE :term', { term: `%${term.replace(/[\\%_]/g, '\\$&')}%` });
        }
        const totalItems = await qb.getCount();
        const take = clampTake(options?.take ?? undefined);
        if (take === 0) return { items: [], totalItems };
        const rows = await qb
            .select([
                '"t"."id" AS "id"',
                '"t"."name" AS "name"',
                '"d"."name" AS "departmentName"',
                '"t"."headAdministratorId" AS "headAdministratorId"',
            ])
            .orderBy('"t"."name"', 'ASC')
            .addOrderBy('"t"."id"', 'ASC')
            .offset(clampSkip(options?.skip ?? undefined))
            .limit(take)
            .getRawMany<{
                id: number;
                name: string;
                departmentName: string | null;
                headAdministratorId: string;
            }>();
        return {
            items: rows.map(r => ({
                id: String(r.id),
                name: r.name,
                departmentName: r.departmentName,
                headAdministratorId: r.headAdministratorId,
            })),
            totalItems,
        };
    }
}
