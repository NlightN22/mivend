import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery, withAggregateLock } from 'shared';

import { programLockKey, RebateProgramError } from './rebate-program-error';

const PUBLISHABLE = ['active', 'suspended', 'ended'];

// Internal by default. No client query reads programs yet; one that does must require both flags.
@Injectable()
export class RebatePublicationService {
    constructor(private readonly connection: TransactionalConnection) {}

    async setProgram(ctx: RequestContext, programUuid: string, published: boolean): Promise<void> {
        await this.locked(ctx, programUuid, published, txCtx =>
            ctxQuery(
                this.connection,
                txCtx,
                `UPDATE rebate_program SET "publishedToClient" = $2, "updatedAt" = now() WHERE uuid = $1`,
                [programUuid, published],
            ),
        );
    }

    async setParticipation(
        ctx: RequestContext,
        programUuid: string,
        partnerUuid: string,
        published: boolean,
    ): Promise<void> {
        await this.locked(ctx, programUuid, published, async txCtx => {
            const key = [programUuid, partnerUuid];
            const rows = await ctxQuery<unknown[]>(
                this.connection,
                txCtx,
                `SELECT 1 FROM rebate_program_participation WHERE "programUuid" = $1 AND "partnerUuid" = $2 LIMIT 1`,
                key,
            );
            if (rows.length === 0) throw new RebateProgramError('NOT_JOINED');
            await ctxQuery(
                this.connection,
                txCtx,
                `UPDATE rebate_program_participation SET "publishedToClient" = $3, "updatedAt" = now()
                  WHERE "programUuid" = $1 AND "partnerUuid" = $2`,
                [...key, published],
            );
        });
    }

    private locked(
        ctx: RequestContext,
        programUuid: string,
        published: boolean,
        write: (txCtx: RequestContext) => Promise<unknown>,
    ): Promise<unknown> {
        return withAggregateLock(this.connection, ctx, programLockKey(programUuid), async txCtx => {
            const [row] = await ctxQuery<Array<{ status: string }>>(
                this.connection,
                txCtx,
                `SELECT status FROM rebate_program WHERE uuid = $1 LIMIT 1`,
                [programUuid],
            );
            if (!row) throw new RebateProgramError('NOT_FOUND');
            if (published && !PUBLISHABLE.includes(row.status)) {
                throw new RebateProgramError('NOT_PUBLISHABLE');
            }
            return write(txCtx);
        });
    }
}
