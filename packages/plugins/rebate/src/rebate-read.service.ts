import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { clampTake, ctxQuery } from 'shared';

const AGREEMENT = `uuid, number, version, "partnerUuid", status, "templateUuid", "templateVersion", currency,
    "periodFrom"::text, "periodTo"::text, "settlementInterval", metric, scale, "limitAmount"::float8 AS "limitAmount",
    "goalCommitmentUuid", "goalAmount"::float8 AS "goalAmount", "publishedToClient"`;

@Injectable()
export class RebateReadService {
    constructor(private readonly connection: TransactionalConnection) {}

    async agreement(ctx: RequestContext, uuid: string): Promise<Record<string, unknown> | null> {
        const [row] = await ctxQuery<Array<Record<string, unknown>>>(
            this.connection,
            ctx,
            `SELECT ${AGREEMENT} FROM rebate_agreement WHERE uuid = $1 LIMIT 1`,
            [uuid],
        );
        return row ?? null;
    }

    agreementsOfPartner(
        ctx: RequestContext,
        partnerUuid: string,
        take?: number,
    ): Promise<Array<Record<string, unknown>>> {
        return ctxQuery(
            this.connection,
            ctx,
            `SELECT ${AGREEMENT} FROM rebate_agreement WHERE "partnerUuid" = $1 ORDER BY id DESC LIMIT $2`,
            [partnerUuid, clampTake(take)],
        );
    }

    settlements(
        ctx: RequestContext,
        agreementUuid: string,
        take?: number,
    ): Promise<Array<Record<string, unknown>>> {
        return ctxQuery(
            this.connection,
            ctx,
            `SELECT uuid, number, "agreementUuid", "periodFrom"::text, "periodTo"::text, "factBase"::float8 AS "factBase",
                    "ratePercent"::float8 AS "ratePercent", "settledBefore"::float8 AS "settledBefore", amount::float8 AS amount,
                    status, "erpTransferStatus"
               FROM rebate_settlement WHERE "agreementUuid" = $1 ORDER BY "periodTo" DESC LIMIT $2`,
            [agreementUuid, clampTake(take)],
        );
    }
}
