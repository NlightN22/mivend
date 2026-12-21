import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { AccessScopeService } from '@mivend/plugin-access-control';
import { ctxQuery, withAggregateLock } from 'shared';

import { RebateAgreementError } from './rebate-agreement.service';
import { RebateApprovalPort } from './rebate-approval.port';
import { rebateLockKey } from './rebate-basis';
import { isCounterpartyOfPartner } from './rebate-recipient';

const FILED = ['active', 'suspended', 'ended'];

// The recipient of a filed agreement is replaced only by a new approval (docs/rebate.md "Bonus recipient").
@Injectable()
export class RebateRecipientChangeService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly port: RebateApprovalPort,
        private readonly accessScope: AccessScopeService,
    ) {}

    async request(ctx: RequestContext, uuid: string, counterparty: number): Promise<void> {
        const initiatorErpId = await this.accessScope.getActorErpId(ctx);
        if (!initiatorErpId) throw new RebateAgreementError('NO_ERP_ID');
        await withAggregateLock(this.connection, ctx, rebateLockKey(uuid), async txCtx => {
            const [row] = await ctxQuery<
                Array<{ status: string; partnerUuid: string; recipient: number | null }>
            >(
                this.connection,
                txCtx,
                `SELECT status, "partnerUuid", "recipientCounterpartyId" AS recipient
                   FROM rebate_agreement WHERE uuid = $1 LIMIT 1`,
                [uuid],
            );
            if (!row) throw new RebateAgreementError('NOT_FOUND');
            if (!FILED.includes(row.status) || row.recipient === counterparty) {
                throw new RebateAgreementError('BAD_TRANSITION');
            }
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
            const [made] = await ctxQuery<Array<{ uuid: string }>>(
                this.connection,
                txCtx,
                `INSERT INTO rebate_recipient_change (uuid, "agreementUuid", "counterpartyId")
                 VALUES (gen_random_uuid(), $1, $2)
                 ON CONFLICT ("agreementUuid") WHERE "status" = 'approval' DO NOTHING RETURNING uuid`,
                [uuid, counterparty],
            );
            if (!made) throw new RebateAgreementError('NOT_EDITABLE');
            await this.port.enqueue(txCtx, uuid, initiatorErpId, {
                uuid: made.uuid,
                counterpartyId: counterparty,
            });
        });
    }

    async agreementOf(ctx: RequestContext, changeUuid: string): Promise<string | null> {
        const [row] = await ctxQuery<Array<{ agreementUuid: string }>>(
            this.connection,
            ctx,
            `SELECT "agreementUuid" FROM rebate_recipient_change WHERE uuid = $1 LIMIT 1`,
            [changeUuid],
        );
        return row?.agreementUuid ?? null;
    }

    // Call under the agreement lock. A recipient that left the partner meanwhile is not taken.
    async decide(
        ctx: RequestContext,
        changeUuid: string,
        approved: boolean,
    ): Promise<{ applied: true } | { applied: false; reason: string }> {
        const [change] = await ctxQuery<
            Array<{ agreementUuid: string; counterpartyId: number; partnerUuid: string }>
        >(
            this.connection,
            ctx,
            `SELECT c."agreementUuid", c."counterpartyId", a."partnerUuid"
               FROM rebate_recipient_change c JOIN rebate_agreement a ON a.uuid = c."agreementUuid"
              WHERE c.uuid = $1 AND c.status = 'approval' LIMIT 1`,
            [changeUuid],
        );
        if (!change) return { applied: false, reason: 'The recipient change is already decided' };
        const take =
            approved &&
            (await isCounterpartyOfPartner(
                this.connection,
                ctx,
                change.partnerUuid,
                change.counterpartyId,
            ));
        if (take) {
            await ctxQuery(
                this.connection,
                ctx,
                `UPDATE rebate_agreement SET "recipientCounterpartyId" = $2, "updatedAt" = now() WHERE uuid = $1`,
                [change.agreementUuid, change.counterpartyId],
            );
        }
        await ctxQuery(
            this.connection,
            ctx,
            `UPDATE rebate_recipient_change SET status = $2, "updatedAt" = now() WHERE uuid = $1`,
            [changeUuid, take ? 'approved' : 'rejected'],
        );
        return { applied: true };
    }
}
