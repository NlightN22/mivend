import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQueryBounded, withAggregateLock } from 'shared';

import { StaffPositionHolder } from '../entities/staff-position-holder.entity';
import { StaffPosition } from '../entities/staff-position.entity';
import { PartnerRefusalError } from '../partner-errors';

export const STAFF_POSITION_LOCK_KEY = 'staff-positions';

// The position a person holds, created with the person as its holder on first use.
@Injectable()
export class StaffPositionService {
    constructor(private readonly connection: TransactionalConnection) {}

    async ensureFor(ctx: RequestContext, administratorId: string): Promise<number> {
        return withAggregateLock(this.connection, ctx, STAFF_POSITION_LOCK_KEY, async tx => {
            const [held] = await ctxQueryBounded<{ id: number }>(
                this.connection,
                tx,
                `SELECT "id" FROM "staff_position" WHERE "administratorId" = $1`,
                [administratorId],
                1,
            );
            if (held) return Number(held.id);
            const [admin] = await ctxQueryBounded<{ name: string }>(
                this.connection,
                tx,
                `SELECT COALESCE(NULLIF(trim(concat("firstName", ' ', "lastName")), ''), "id"::text) AS name
                 FROM "administrator" WHERE "id"::text = $1 AND "deletedAt" IS NULL`,
                [administratorId],
                1,
            );
            if (!admin) throw new PartnerRefusalError('ownerUnknown');
            const position = await this.connection.getRepository(tx, StaffPosition).save(
                new StaffPosition({
                    name: admin.name,
                    administratorId,
                    headAdministratorId: null,
                }),
            );
            const [{ today }] = await ctxQueryBounded<{ today: string }>(
                this.connection,
                tx,
                `SELECT CURRENT_DATE::text AS today`,
                [],
                1,
            );
            await this.connection.getRepository(tx, StaffPositionHolder).save(
                new StaffPositionHolder({
                    positionId: Number(position.id),
                    administratorId,
                    validFrom: today,
                    validTo: null,
                }),
            );
            return Number(position.id);
        });
    }
}
