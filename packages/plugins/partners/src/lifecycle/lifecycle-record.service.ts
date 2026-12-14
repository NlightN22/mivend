import { Injectable } from '@nestjs/common';
import {
    EntityNotFoundError,
    RequestContext,
    TransactionalConnection,
    UserInputError,
} from '@vendure/core';

import { todayIso } from '../date-today';
import { Partner } from '../entities/partner.entity';
import { PartnerRefusalError } from '../partner-errors';
import { PartnerScopeService } from '../partner-scope.service';
import { PartnerLifecycleReason } from './entities/partner-lifecycle-reason.entity';
import { PartnerLifecycleRecord } from './entities/partner-lifecycle-record.entity';
import { PartnerLifecycleTransition } from './entities/partner-lifecycle-transition.entity';
import type { LifecycleRecordDto } from './lifecycle-read.service';

export const LIFECYCLE_TEXT_MAX = 2000;

export interface LifecycleRecordInput {
    transitionId: number;
    reasonCode: string;
    actionText?: string | null;
    comment?: string | null;
    followUpOn?: string | null;
}

const clean = (text: string | null | undefined): string | null => text?.trim() || null;

// The manager says why and what was done; the state itself stays computed. Append-only, so no read-compute-write on a shared row.
@Injectable()
export class LifecycleRecordService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly scopes: PartnerScopeService,
    ) {}

    async record(ctx: RequestContext, input: LifecycleRecordInput): Promise<LifecycleRecordDto> {
        const transition = await this.connection
            .getRepository(ctx, PartnerLifecycleTransition)
            .findOne({ where: { id: input.transitionId } });
        if (!transition)
            throw new EntityNotFoundError('PartnerLifecycleTransition', input.transitionId);
        const partner = await this.connection
            .getRepository(ctx, Partner)
            .findOne({ where: { id: transition.partnerId } });
        if (!partner) throw new EntityNotFoundError('Partner', transition.partnerId);
        await this.scopes.assertCanWrite(ctx, partner);
        const reason = await this.connection
            .getRepository(ctx, PartnerLifecycleReason)
            .findOne({ where: { code: input.reasonCode, isActive: true } });
        if (!reason) throw new PartnerRefusalError('lifecycleReasonUnknown');
        const actionText = clean(input.actionText);
        const comment = clean(input.comment);
        if ([actionText, comment].some(t => t !== null && t.length > LIFECYCLE_TEXT_MAX))
            throw new PartnerRefusalError('lifecycleTextTooLong');
        const followUpOn = input.followUpOn?.trim() || null;
        if (followUpOn && !/^\d{4}-\d{2}-\d{2}$/.test(followUpOn))
            throw new UserInputError('Invalid follow-up date');
        if (followUpOn && followUpOn < todayIso())
            throw new PartnerRefusalError('lifecycleFollowUpPast');
        const authorAdministratorId = await this.scopes.currentAdministratorId(ctx);
        const saved = await this.connection.getRepository(ctx, PartnerLifecycleRecord).save(
            new PartnerLifecycleRecord({
                partnerId: transition.partnerId,
                transitionId: Number(transition.id),
                reasonId: Number(reason.id),
                actionText,
                comment,
                followUpOn,
                authorAdministratorId,
            }),
        );
        return {
            id: Number(saved.id),
            reasonCode: reason.code,
            actionText,
            comment,
            followUpOn,
            followUpOutcome: null,
            authorName: null,
            createdAt: saved.createdAt,
        };
    }
}
