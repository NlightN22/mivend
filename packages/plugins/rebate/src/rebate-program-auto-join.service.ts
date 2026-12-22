import { Injectable, Logger } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery } from 'shared';

import { RebateProgramJoinService } from './rebate-program-join.service';
import { RebateProgramError } from './rebate-program-error';

const PAGE = 200;
const LOG = 'Rebate';

export interface AutoJoinResult {
    programs: number;
    joined: number;
    skipped: number;
    failed: number;
}

// Joins the partners that match the rules of a program whose template allows automatic joining; later runs add new matches.
@Injectable()
export class RebateProgramAutoJoinService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly joins: RebateProgramJoinService,
    ) {}

    async run(ctx: RequestContext, today: string): Promise<AutoJoinResult> {
        const programs = await ctxQuery<Array<{ uuid: string }>>(
            this.connection,
            ctx,
            // unbounded-ok: capped by LIMIT 200 active programs of one template mode
            `SELECT p.uuid FROM rebate_program p JOIN rebate_template t ON t.uuid = p."templateUuid"
              WHERE p.status = 'active' AND p."periodTo" >= $1::date AND NOT p."requiresAcceptance"
                AND p."goalKind" = 'threshold' AND t.definition -> 'joiningModes' ? 'automatic'
              ORDER BY p.id LIMIT 200`,
            [today],
        );
        const result: AutoJoinResult = {
            programs: programs.length,
            joined: 0,
            skipped: 0,
            failed: 0,
        };
        for (const { uuid } of programs) await this.fill(ctx, uuid, result);
        return result;
    }

    private async fill(
        ctx: RequestContext,
        programUuid: string,
        result: AutoJoinResult,
    ): Promise<void> {
        let after = 0;
        for (;;) {
            const partners = await ctxQuery<Array<{ id: number; uuid: string }>>(
                this.connection,
                ctx,
                `SELECT id, uuid FROM partner pt
                  WHERE pt.id > $1 AND pt.status = 'active' AND NOT EXISTS (
                    SELECT 1 FROM rebate_program_participation x
                     WHERE x."programUuid" = $2 AND x."partnerUuid" = pt.uuid)
                  ORDER BY pt.id LIMIT ${PAGE}`,
                [after, programUuid],
            );
            if (partners.length === 0) return;
            for (const partner of partners) {
                after = partner.id;
                await this.joinOne(ctx, programUuid, partner.uuid, result);
            }
        }
    }

    private async joinOne(
        ctx: RequestContext,
        programUuid: string,
        partnerUuid: string,
        result: AutoJoinResult,
    ): Promise<void> {
        try {
            await this.joins.join(
                ctx,
                { programUuid, partnerUuid, goalAmount: null, baseAmount: null },
                null,
                'automatic',
            );
            result.joined += 1;
        } catch (error) {
            if (!(error instanceof RebateProgramError)) {
                result.failed += 1;
                Logger.error(
                    `Automatic joining of ${partnerUuid} to ${programUuid} failed: ${error instanceof Error ? error.message : String(error)}`,
                    error instanceof Error ? error.stack : undefined,
                    LOG,
                );
                return;
            }
            result.skipped += 1;
            if (['SCOPE_UNKNOWN', 'INVALID'].includes(error.code)) {
                Logger.warn(
                    `Automatic joining of ${partnerUuid} to ${programUuid} waits: ${error.code} ${error.issues.join(',')}`,
                    LOG,
                );
            }
        }
    }
}
