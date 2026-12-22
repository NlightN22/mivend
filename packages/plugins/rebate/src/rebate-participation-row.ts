import type { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery } from 'shared';

import type { RebateParticipationStatus } from './entities/rebate-program-participation.entity';

export interface ParticipationState {
    uuid: string;
    status: RebateParticipationStatus;
    joinedOn: string;
    exitedOn: string | null;
    previousExitDate: string | null;
    attempt: number;
    updatedAt: Date;
}

export interface ParticipationValues {
    programUuid: string;
    programVersion: number;
    partnerUuid: string;
    baseAmount: number | null;
    goalAmount: number | null;
    joinedByUserId: number | null;
    goalPartnerCommitmentUuid: string | null;
    // 'client' rows are visible to the client at once: it filed them itself.
    joiningMode: 'manager' | 'client' | 'automatic';
}

export interface RejoinValues {
    countedFrom: string;
    previousExitDate: string | null;
    attempt: number;
    comment: string | null;
}

// The open row of the partner in the program, else the last exited one.
export async function currentParticipation(
    connection: TransactionalConnection,
    ctx: RequestContext,
    programUuid: string,
    partnerUuid: string,
): Promise<ParticipationState | undefined> {
    const [row] = await ctxQuery<ParticipationState[]>(
        connection,
        ctx,
        `SELECT uuid, status, "joinedAt"::date::text AS "joinedOn", "exitedOn"::text AS "exitedOn",
                "previousExitDate"::text AS "previousExitDate", attempt, "updatedAt"
           FROM rebate_program_participation WHERE "programUuid" = $1 AND "partnerUuid" = $2
          ORDER BY (status <> 'exited') DESC, id DESC LIMIT 1`,
        [programUuid, partnerUuid],
    );
    return row;
}

// A declined row is filed again as its next attempt; an exited one stays as history and a new row is added.
export async function saveParticipation(
    connection: TransactionalConnection,
    ctx: RequestContext,
    values: ParticipationValues,
    rejoin: RejoinValues | null,
): Promise<string> {
    const [row] = await ctxQuery<Array<{ uuid: string }>>(
        connection,
        ctx,
        `INSERT INTO rebate_program_participation (uuid, "programUuid", "programVersion", "partnerUuid", "baseAmount",
                "goalAmount", "joiningMode", "joinedAt", "joinedByUserId", "goalPartnerCommitmentUuid",
                status, "countedFrom", "previousExitDate", attempt, "rejoinComment", "publishedToClient")
         VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, $13, now(), $6, $7, $8, $9, $10, $11, $12, $14)
         ON CONFLICT ("programUuid", "partnerUuid") WHERE status <> 'exited' DO UPDATE
            SET "programVersion" = EXCLUDED."programVersion", "baseAmount" = EXCLUDED."baseAmount",
                "goalAmount" = EXCLUDED."goalAmount", "goalPartnerCommitmentUuid" = EXCLUDED."goalPartnerCommitmentUuid",
                "joinedByUserId" = EXCLUDED."joinedByUserId", status = EXCLUDED.status,
                "countedFrom" = EXCLUDED."countedFrom", attempt = EXCLUDED.attempt,
                "rejoinComment" = EXCLUDED."rejoinComment", "joiningMode" = EXCLUDED."joiningMode",
                "publishedToClient" = rebate_program_participation."publishedToClient" OR EXCLUDED."publishedToClient",
                "updatedAt" = now()
         RETURNING uuid`,
        [
            values.programUuid,
            values.programVersion,
            values.partnerUuid,
            values.baseAmount,
            values.goalAmount,
            values.joinedByUserId,
            values.goalPartnerCommitmentUuid,
            rejoin ? 'approval' : 'joined',
            rejoin?.countedFrom ?? null,
            rejoin?.previousExitDate ?? null,
            rejoin?.attempt ?? 1,
            rejoin?.comment ?? null,
            values.joiningMode,
            values.joiningMode === 'client',
        ],
    );
    return row.uuid;
}
