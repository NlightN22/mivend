import { Injectable } from '@nestjs/common';
import { ForbiddenError, RequestContext, TransactionalConnection } from '@vendure/core';
import { StaffPosition } from '@mivend/plugin-partners';
import { ctxQueryBounded } from 'shared';

import { TerritoryRefusalError } from '../territory-errors';
import type { TerritoryScope } from '../types';
import { positionVisibilityClause } from './position-scope';

// Whether the caller's area reaches a position; the same rule lists the positions to pick and guards their changes.
@Injectable()
export class PositionAccessService {
    constructor(private readonly connection: TransactionalConnection) {}

    async assertVisible(
        ctx: RequestContext,
        scope: TerritoryScope,
        positionId: number,
    ): Promise<void> {
        if (scope.kind === 'own') throw new ForbiddenError();
        const clause = positionVisibilityClause(scope);
        if (!clause) {
            const [row] = await ctxQueryBounded<{ id: number }>(
                this.connection,
                ctx,
                `SELECT "id" FROM "staff_position" WHERE "id" = $1`,
                [positionId],
                1,
            );
            if (!row) throw new TerritoryRefusalError('positionNotVisible');
            return;
        }
        const found = await this.connection
            .getRepository(ctx, StaffPosition)
            .createQueryBuilder('sp')
            .where('"sp"."id" = :positionId', { positionId })
            .andWhere(clause.sql, clause.params)
            .getCount();
        if (found === 0) throw new TerritoryRefusalError('positionNotVisible');
    }

    // The position the person holds now, if any.
    async heldBy(ctx: RequestContext, administratorId: string): Promise<number[]> {
        const rows = await ctxQueryBounded<{ id: number }>(
            this.connection,
            ctx,
            `SELECT "id" FROM "staff_position" WHERE "administratorId" = $1`,
            [administratorId],
            1,
        );
        return rows.map(row => Number(row.id));
    }

    async holderOf(ctx: RequestContext, positionId: number): Promise<string | null> {
        const [row] = await ctxQueryBounded<{ administratorId: string | null }>(
            this.connection,
            ctx,
            `SELECT "administratorId" FROM "staff_position" WHERE "id" = $1`,
            [positionId],
            1,
        );
        return row?.administratorId ?? null;
    }
}
