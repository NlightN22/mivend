import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { NumberingService } from '@mivend/plugin-numbering';
import { ctxQuery, withAggregateLock } from 'shared';

import { RebateAgreementError } from './rebate-agreement.service';
import { partnerLockKey, rebateLockKey } from './rebate-basis';
import { RebateFactPort } from './rebate-fact-source';
import { earliestStart } from './rebate-notice';

const COPIED = `"partnerUuid", "templateUuid", "templateVersion", currency, "periodTo", "settlementInterval", metric, scale,
    "limitAmount", "goalPartnerCommitmentUuid", "goalAmount", assortment, growth, "belowFloorAllowed", "goalSnapshotAmount",
    "scaleMethod", "recipientCounterpartyId", "fundingOwnPercent", "fundingSupplierPercent"`;

interface Predecessor {
    status: string;
    partnerUuid: string;
    periodFrom: string;
    periodTo: string;
}

// New terms of a running agreement are a successor draft; approving it ends the predecessor the day before (docs/rebate.md).
@Injectable()
export class RebateVersionService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly numbering: NumberingService,
        private readonly facts: RebateFactPort,
    ) {}

    async create(
        ctx: RequestContext,
        uuid: string,
        effectiveFrom: string,
        userId: number | null,
    ): Promise<string> {
        const { partnerUuid } = await this.predecessor(ctx, uuid);
        return withAggregateLock(this.connection, ctx, partnerLockKey(partnerUuid), partnerCtx =>
            withAggregateLock(this.connection, partnerCtx, rebateLockKey(uuid), txCtx =>
                this.createLocked(txCtx, uuid, effectiveFrom, userId),
            ),
        );
    }

    private async createLocked(
        ctx: RequestContext,
        uuid: string,
        effectiveFrom: string,
        userId: number | null,
    ): Promise<string> {
        const source = await this.predecessor(ctx, uuid);
        if (source.status !== 'active' && source.status !== 'suspended') {
            throw new RebateAgreementError('BAD_TRANSITION');
        }
        // A successor already being prepared is the answer: there is never a second one.
        const [open] = await ctxQuery<Array<{ uuid: string }>>(
            this.connection,
            ctx,
            `SELECT uuid FROM rebate_agreement WHERE "supersedesUuid" = $1 AND status <> 'ended' LIMIT 1`,
            [uuid],
        );
        if (open) return open.uuid;
        if (
            !/^\d{4}-\d{2}-\d{2}$/.test(effectiveFrom) ||
            effectiveFrom < earliestStart(today()) ||
            effectiveFrom <= source.periodFrom ||
            effectiveFrom > source.periodTo
        ) {
            throw new RebateAgreementError('INVALID', ['NOTICE_PERIOD']);
        }
        const number = await this.numbering.next(ctx, 'rebate-agreement');
        const [made] = await ctxQuery<Array<{ uuid: string }>>(
            this.connection,
            ctx,
            `INSERT INTO rebate_agreement (uuid, number, "supersedesUuid", "periodFrom", "createdByUserId", ${COPIED})
             SELECT gen_random_uuid(), $2, uuid, $3, $4, ${COPIED} FROM rebate_agreement WHERE uuid = $1
             RETURNING uuid`,
            [uuid, number, effectiveFrom, userId],
        );
        await ctxQuery(
            this.connection,
            ctx,
            `INSERT INTO rebate_agreement_contract (uuid, "agreementUuid", "contractId")
             SELECT gen_random_uuid(), $2, "contractId" FROM rebate_agreement_contract WHERE "agreementUuid" = $1`,
            [uuid, made.uuid],
        );
        await this.facts.copyScopes(ctx, uuid, made.uuid);
        return made.uuid;
    }

    private async predecessor(ctx: RequestContext, uuid: string): Promise<Predecessor> {
        const [row] = await ctxQuery<Predecessor[]>(
            this.connection,
            ctx,
            `SELECT status, "partnerUuid", "periodFrom"::text AS "periodFrom", "periodTo"::text AS "periodTo"
               FROM rebate_agreement WHERE uuid = $1 LIMIT 1`,
            [uuid],
        );
        if (!row) throw new RebateAgreementError('NOT_FOUND');
        return row;
    }
}

const today = (): string => new Date().toISOString().slice(0, 10);
