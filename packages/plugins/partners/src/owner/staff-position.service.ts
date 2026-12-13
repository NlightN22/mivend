import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQueryBounded } from 'shared';

import { StaffPosition } from '../entities/staff-position.entity';
import { PartnerRefusalError } from '../partner-errors';

// The position of a person, created on first use; the vacancy and multi-position work of P3.4 builds on this table.
@Injectable()
export class StaffPositionService {
    constructor(private readonly connection: TransactionalConnection) {}

    async ensureFor(ctx: RequestContext, administratorId: string): Promise<number> {
        const [admin] = await ctxQueryBounded<{ name: string }>(
            this.connection,
            ctx,
            `SELECT COALESCE(NULLIF(trim(concat("firstName", ' ', "lastName")), ''), "id"::text) AS name
             FROM "administrator" WHERE "id"::text = $1 AND "deletedAt" IS NULL`,
            [administratorId],
            1,
        );
        if (!admin) throw new PartnerRefusalError('ownerUnknown');
        await this.connection.getRepository(ctx, StaffPosition).query(
            `INSERT INTO "staff_position" ("uuid", "name", "administratorId") VALUES (gen_random_uuid(), $1, $2)
             ON CONFLICT ("administratorId") WHERE "administratorId" IS NOT NULL DO NOTHING`,
            [admin.name, administratorId],
        );
        const [row] = await ctxQueryBounded<{ id: number }>(
            this.connection,
            ctx,
            `SELECT "id" FROM "staff_position" WHERE "administratorId" = $1`,
            [administratorId],
            1,
        );
        return Number(row.id);
    }
}
