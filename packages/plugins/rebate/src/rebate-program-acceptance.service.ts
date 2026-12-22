import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { NumberingService } from '@mivend/plugin-numbering';
import { ctxQuery, withAggregateLock } from 'shared';

import { reachSql, type PartnerReach } from './rebate-partner-reach';

import type { RebateAcceptanceChannel } from './entities/rebate-program-acceptance.entity';
import { programLockKey, RebateProgramError } from './rebate-program-error';

export interface AcceptanceActor {
    channel: RebateAcceptanceChannel;
    userId: number | null;
    note: string | null;
}

export interface RebateAcceptanceRow {
    uuid: string;
    number: string;
    programUuid: string;
    partnerUuid: string;
    termsVersion: number;
    channel: RebateAcceptanceChannel;
    acceptedByName: string;
    acceptedAt: Date;
    note: string | null;
}

const COLUMNS = `a.uuid, a.number, a."programUuid", a."partnerUuid", a."termsVersion", a.channel, a."acceptedByName", a."acceptedAt", a.note`;

interface ProgramState {
    status: string;
    version: number;
    requiresAcceptance: boolean;
    publishedToClient: boolean;
    periodOpen: boolean;
    joined: boolean;
    participationPublished: boolean;
}

// Records the consent of a partner to the current terms version; a repeat returns the stored row. It holds the program lock,
// so an accrual running in parallel sees either no acceptance or the whole row.
@Injectable()
export class RebateProgramAcceptanceService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly numbering: NumberingService,
    ) {}

    accept(
        ctx: RequestContext,
        programUuid: string,
        partnerUuid: string,
        termsVersion: number,
        actor: AcceptanceActor,
    ): Promise<RebateAcceptanceRow> {
        return withAggregateLock(this.connection, ctx, programLockKey(programUuid), async txCtx => {
            const state = await this.state(txCtx, programUuid, partnerUuid);
            const client = actor.channel === 'client';
            const open = ['active', 'suspended'].includes(state?.status ?? '') && state?.periodOpen;
            if (!state || !open || !state.joined) throw new RebateProgramError('NOT_FOUND');
            if (client && !(state.publishedToClient && state.participationPublished)) {
                throw new RebateProgramError('NOT_FOUND');
            }
            if (!state.requiresAcceptance) throw new RebateProgramError('ACCEPTANCE_NOT_REQUIRED');
            if (state.version !== termsVersion)
                throw new RebateProgramError('TERMS_VERSION_CHANGED');
            const existing = await this.find(txCtx, programUuid, partnerUuid, termsVersion);
            if (existing) return existing;
            const name = await this.actorName(txCtx, actor);
            const number = await this.numbering.next(txCtx, 'rebate-acceptance');
            const [row] = await ctxQuery<RebateAcceptanceRow[]>(
                this.connection,
                txCtx,
                `INSERT INTO rebate_program_acceptance (uuid, number, "programUuid", "partnerUuid", "termsVersion", channel,
                        "acceptedByCustomerId", "acceptedByUserId", "acceptedByName", "acceptedAt", note)
                 VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, $6, $7, $8, now(), $9) RETURNING uuid, number, "programUuid", "partnerUuid", "termsVersion", channel, "acceptedByName", "acceptedAt", note`,
                [
                    number,
                    programUuid,
                    partnerUuid,
                    termsVersion,
                    actor.channel,
                    name.customerId,
                    actor.userId,
                    name.name,
                    actor.note,
                ],
            );
            return row;
        });
    }

    list(
        ctx: RequestContext,
        programUuid: string,
        partnerUuid: string | null,
        reach: PartnerReach,
        take: number,
    ): Promise<RebateAcceptanceRow[]> {
        const values: unknown[] = [programUuid, partnerUuid, take];
        const reached = reachSql(reach, 'pt.id', values);
        return ctxQuery(
            this.connection,
            ctx,
            `SELECT ${COLUMNS} FROM rebate_program_acceptance a JOIN partner pt ON pt.uuid = a."partnerUuid"
              WHERE a."programUuid" = $1 AND ($2::uuid IS NULL OR a."partnerUuid" = $2)
                ${reached ? `AND ${reached}` : ''}
              ORDER BY a.id DESC LIMIT $3`,
            values,
        );
    }

    private async find(
        ctx: RequestContext,
        programUuid: string,
        partnerUuid: string,
        termsVersion: number,
    ): Promise<RebateAcceptanceRow | null> {
        const [row] = await ctxQuery<RebateAcceptanceRow[]>(
            this.connection,
            ctx,
            `SELECT ${COLUMNS} FROM rebate_program_acceptance a
              WHERE a."programUuid" = $1 AND a."partnerUuid" = $2 AND a."termsVersion" = $3 LIMIT 1`,
            [programUuid, partnerUuid, termsVersion],
        );
        return row ?? null;
    }

    private async state(
        ctx: RequestContext,
        programUuid: string,
        partnerUuid: string,
    ): Promise<ProgramState | null> {
        const [row] = await ctxQuery<ProgramState[]>(
            this.connection,
            ctx,
            `SELECT p.status, p.version, p."requiresAcceptance", p."publishedToClient", p."periodTo" >= current_date AS "periodOpen",
                    COALESCE(x.status = 'joined', false) AS joined, COALESCE(x."publishedToClient", false) AS "participationPublished"
               FROM rebate_program p
               LEFT JOIN rebate_program_participation x ON x."programUuid" = p.uuid AND x."partnerUuid" = $2
              WHERE p.uuid = $1 ORDER BY (x.status = 'joined') DESC NULLS LAST LIMIT 1`,
            [programUuid, partnerUuid],
        );
        return row ?? null;
    }

    private async actorName(
        ctx: RequestContext,
        actor: AcceptanceActor,
    ): Promise<{ customerId: number | null; name: string }> {
        if (actor.channel === 'client') {
            const [row] = await ctxQuery<Array<{ id: number; name: string }>>(
                this.connection,
                ctx,
                `SELECT id, trim(concat("firstName", ' ', "lastName")) AS name FROM customer WHERE "userId" = $1 LIMIT 1`,
                [actor.userId],
            );
            return { customerId: row?.id ?? null, name: row?.name ?? '' };
        }
        const [row] = await ctxQuery<Array<{ name: string }>>(
            this.connection,
            ctx,
            `SELECT trim(concat("firstName", ' ', "lastName")) AS name FROM administrator WHERE "userId" = $1 LIMIT 1`,
            [actor.userId],
        );
        return { customerId: null, name: row?.name ?? '' };
    }
}
