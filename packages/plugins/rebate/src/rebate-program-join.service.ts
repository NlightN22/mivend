import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery, withAggregateLock } from 'shared';

import type { RebateParticipationStatus } from './entities/rebate-program-participation.entity';
import type { RebateProgramStatus } from './entities/rebate-program.entity';
import { validDay } from './rebate-agreement-validate';
import { goalIsAmbiguous, snapshotGoalCommitment } from './rebate-goal';
import { RebateFactPort } from './rebate-fact-source';
import { overlappingRebate } from './rebate-live-overlap';
import { keepRecipient } from './rebate-recipient';
import { RebateScopePort } from './rebate-scope-port';
import { programLockKey, RebateProgramError } from './rebate-program-error';
import { programScope } from './rebate-program-scope';
import { validateJoin } from './rebate-program-validate';

export interface JoinInput {
    programUuid: string;
    partnerUuid: string;
    goalAmount: number | null;
    goalPartnerCommitmentUuid?: string | null;
    baseAmount: number | null;
}

interface ProgramRow {
    currency: string;
    version: number;
    status: RebateProgramStatus;
    periodFrom: string;
    periodTo: string;
    goalAmount: string | null;
    joiningModes: string[] | null;
}

const MODE = 'manager';

// Joining and exit are serialized with the status of the program under one lock; a repeat join returns the same row.
@Injectable()
export class RebateProgramJoinService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly scopes: RebateScopePort,
        private readonly facts: RebateFactPort,
    ) {}

    async join(ctx: RequestContext, input: JoinInput, userId: number | null): Promise<string> {
        const issues = validateJoin(input.goalAmount, input.baseAmount);
        if (goalIsAmbiguous(input.goalPartnerCommitmentUuid, input.goalAmount)) {
            issues.push('GOAL_AMBIGUOUS');
        }
        if (issues.length > 0) throw new RebateProgramError('INVALID', issues);
        const partnerId = await this.partnerId(ctx, input.partnerUuid);
        return withAggregateLock(
            this.connection,
            ctx,
            `rebate-partner:${input.partnerUuid}`,
            partnerCtx => this.joinLocked(partnerCtx, input, partnerId, userId),
        );
    }

    private joinLocked(
        ctx: RequestContext,
        input: JoinInput,
        partnerId: number,
        userId: number | null,
    ): Promise<string> {
        return withAggregateLock(
            this.connection,
            ctx,
            programLockKey(input.programUuid),
            async txCtx => {
                const program = await this.program(txCtx, input.programUuid);
                const existing = await this.participation(txCtx, input);
                if (existing?.status === 'exited') throw new RebateProgramError('ALREADY_EXITED');
                if (existing) return existing.uuid;
                if (program.status !== 'active') throw new RebateProgramError('PROGRAM_NOT_ACTIVE');
                if (program.periodTo < new Date().toISOString().slice(0, 10)) {
                    throw new RebateProgramError('PROGRAM_ENDED');
                }
                await this.assertInsideScope(txCtx, input.programUuid, partnerId);
                if (!(program.joiningModes ?? []).includes(MODE)) {
                    throw new RebateProgramError('JOINING_MODE_NOT_ALLOWED');
                }
                const clash = await overlappingRebate(this.connection, txCtx, this.facts, {
                    owner: { kind: 'program', uuid: input.programUuid },
                    partnerUuid: input.partnerUuid,
                    periodFrom: program.periodFrom,
                    periodTo: program.periodTo,
                });
                if (clash) throw new RebateProgramError('OVERLAP', [clash]);
                const linked = await snapshotGoalCommitment(
                    this.connection,
                    txCtx,
                    input.goalPartnerCommitmentUuid,
                    { ...program, partnerUuid: input.partnerUuid },
                );
                if (linked.issues.length > 0)
                    throw new RebateProgramError('INVALID', linked.issues);
                const goal =
                    linked.snapshot ??
                    input.goalAmount ??
                    (program.goalAmount === null ? null : Number(program.goalAmount));
                const [row] = await ctxQuery<Array<{ uuid: string }>>(
                    this.connection,
                    txCtx,
                    `INSERT INTO rebate_program_participation (uuid, "programUuid", "programVersion", "partnerUuid", "baseAmount",
                            "goalAmount", "joiningMode", "joinedAt", "joinedByUserId", "goalPartnerCommitmentUuid")
                     VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, $6, now(), $7, $8)
                     ON CONFLICT ("programUuid", "partnerUuid") DO UPDATE SET "partnerUuid" = EXCLUDED."partnerUuid"
                     RETURNING uuid`,
                    [
                        input.programUuid,
                        program.version,
                        input.partnerUuid,
                        input.baseAmount,
                        goal,
                        MODE,
                        userId,
                        input.goalPartnerCommitmentUuid ?? null,
                    ],
                );
                await keepRecipient(
                    this.connection,
                    txCtx,
                    'rebate_program_participation',
                    row.uuid,
                    input.partnerUuid,
                );
                return row.uuid;
            },
        );
    }

    async exit(
        ctx: RequestContext,
        programUuid: string,
        partnerUuid: string,
        exitDate: string | null,
    ): Promise<void> {
        if (exitDate !== null && !validDay(exitDate))
            throw new RebateProgramError('INVALID', ['EXIT_DATE_INVALID']);
        await withAggregateLock(this.connection, ctx, programLockKey(programUuid), async txCtx => {
            const program = await this.program(txCtx, programUuid);
            const row = await this.participation(txCtx, { programUuid, partnerUuid });
            if (!row) throw new RebateProgramError('NOT_JOINED');
            if (row.status === 'exited') return;
            if (exitDate !== null && (exitDate < row.joinedOn || exitDate > program.periodTo)) {
                throw new RebateProgramError('INVALID', ['EXIT_DATE_OUT_OF_RANGE']);
            }
            await ctxQuery(
                this.connection,
                txCtx,
                `UPDATE rebate_program_participation SET status = 'exited', "exitedOn" = COALESCE($3::date, LEAST(current_date, $4::date)), "updatedAt" = now()
                  WHERE "programUuid" = $1 AND "partnerUuid" = $2`,
                [programUuid, partnerUuid, exitDate, program.periodTo],
            );
        });
    }

    private async assertInsideScope(
        ctx: RequestContext,
        programUuid: string,
        partnerId: number,
    ): Promise<void> {
        const scopeUuid = (await programScope(this.connection, ctx, programUuid))?.uuid;
        if (!scopeUuid) throw new RebateProgramError('SCOPE_MISSING');
        const result = await this.scopes.evaluatePartner(ctx, scopeUuid, partnerId);
        if (result === 'matched') return;
        throw new RebateProgramError(result === 'not_matched' ? 'OUT_OF_SCOPE' : 'SCOPE_UNKNOWN');
    }

    private async partnerId(ctx: RequestContext, partnerUuid: string): Promise<number> {
        const [row] = await ctxQuery<Array<{ id: number }>>(
            this.connection,
            ctx,
            `SELECT id FROM partner WHERE uuid = $1 LIMIT 1`,
            [partnerUuid],
        );
        if (!row) throw new RebateProgramError('PARTNER_NOT_FOUND');
        return row.id;
    }

    private async program(ctx: RequestContext, uuid: string): Promise<ProgramRow> {
        const [row] = await ctxQuery<ProgramRow[]>(
            this.connection,
            ctx,
            `SELECT p.currency, p.version, p.status, p."periodFrom"::text AS "periodFrom", p."periodTo"::text AS "periodTo", p."goalAmount"::text AS "goalAmount", t.definition -> 'joiningModes' AS "joiningModes"
               FROM rebate_program p LEFT JOIN rebate_template t ON t.uuid = p."templateUuid" WHERE p.uuid = $1 LIMIT 1`,
            [uuid],
        );
        if (!row) throw new RebateProgramError('NOT_FOUND');
        return row;
    }

    private async participation(
        ctx: RequestContext,
        key: { programUuid: string; partnerUuid: string },
    ): Promise<{ uuid: string; status: RebateParticipationStatus; joinedOn: string } | undefined> {
        const [row] = await ctxQuery<
            Array<{ uuid: string; status: RebateParticipationStatus; joinedOn: string }>
        >(
            this.connection,
            ctx,
            `SELECT uuid, status, "joinedAt"::date::text AS "joinedOn" FROM rebate_program_participation WHERE "programUuid" = $1 AND "partnerUuid" = $2 LIMIT 1`,
            [key.programUuid, key.partnerUuid],
        );
        return row;
    }
}
