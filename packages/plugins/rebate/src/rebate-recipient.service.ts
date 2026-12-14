import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery, withAggregateLock } from 'shared';

import { RebateAgreementError } from './rebate-agreement.service';
import { RebateApprovalService } from './rebate-approval.service';
import { programLockKey, RebateProgramError } from './rebate-program-error';
import { isCounterpartyOfPartner } from './rebate-recipient';

interface ParticipationRow {
    uuid: string;
    recipient: number | null;
}

// Whom the bonus is credited to: a counterparty of the partner, not necessarily among the counted ones.
@Injectable()
export class RebateRecipientService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly approvals: RebateApprovalService,
    ) {}

    // A term of the agreement: fixed with the approved version, so it changes only in a draft.
    async setForAgreement(ctx: RequestContext, uuid: string, counterparty: number): Promise<void> {
        await this.approvals.holdRules(ctx, uuid, async (txCtx, editable) => {
            const [row] = await ctxQuery<Array<{ partnerUuid: string }>>(
                this.connection,
                txCtx,
                `SELECT "partnerUuid" FROM rebate_agreement WHERE uuid = $1 LIMIT 1`,
                [uuid],
            );
            if (!row) throw new RebateAgreementError('NOT_FOUND');
            if (!editable) throw new RebateAgreementError('NOT_EDITABLE');
            if (
                !(await isCounterpartyOfPartner(
                    this.connection,
                    txCtx,
                    row.partnerUuid,
                    counterparty,
                ))
            ) {
                throw new RebateAgreementError('RECIPIENT_NOT_OF_PARTNER');
            }
            await ctxQuery(
                this.connection,
                txCtx,
                `UPDATE rebate_agreement SET "recipientCounterpartyId" = $2, "updatedAt" = now() WHERE uuid = $1`,
                [uuid, counterparty],
            );
        });
    }

    // Changeable until money was calculated for the named recipient; an empty or departed one can always be replaced.
    async setForParticipation(
        ctx: RequestContext,
        programUuid: string,
        partnerUuid: string,
        counterparty: number,
    ): Promise<void> {
        await withAggregateLock(this.connection, ctx, programLockKey(programUuid), async txCtx => {
            const [row] = await ctxQuery<ParticipationRow[]>(
                this.connection,
                txCtx,
                `SELECT uuid, "recipientCounterpartyId" AS recipient FROM rebate_program_participation
                  WHERE "programUuid" = $1 AND "partnerUuid" = $2 LIMIT 1`,
                [programUuid, partnerUuid],
            );
            if (!row) throw new RebateProgramError('NOT_JOINED');
            if (row.recipient === counterparty) return;
            if (!(await this.ofPartner(txCtx, partnerUuid, counterparty))) {
                throw new RebateProgramError('RECIPIENT_NOT_OF_PARTNER');
            }
            if (
                row.recipient !== null &&
                (await this.ofPartner(txCtx, partnerUuid, row.recipient)) &&
                (await this.settled(txCtx, row.uuid))
            ) {
                throw new RebateProgramError('RECIPIENT_LOCKED');
            }
            await ctxQuery(
                this.connection,
                txCtx,
                `UPDATE rebate_program_participation SET "recipientCounterpartyId" = $2, "updatedAt" = now() WHERE uuid = $1`,
                [row.uuid, counterparty],
            );
        });
    }

    private ofPartner(ctx: RequestContext, partnerUuid: string, id: number): Promise<boolean> {
        return isCounterpartyOfPartner(this.connection, ctx, partnerUuid, id);
    }

    private async settled(ctx: RequestContext, participationUuid: string): Promise<boolean> {
        const rows = await ctxQuery<unknown[]>(
            this.connection,
            ctx,
            `SELECT 1 FROM rebate_settlement WHERE "agreementUuid" = $1 LIMIT 1`,
            [participationUuid],
        );
        return rows.length > 0;
    }
}
