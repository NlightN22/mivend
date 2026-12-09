import { Injectable, OnModuleInit } from '@nestjs/common';
import { TransactionalConnection } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { registerInboundErrorProvider } from 'shared';
import type { InboundErrorProvider, InboundErrorRow } from 'shared';
import type { ObjectLiteral, SelectQueryBuilder } from 'typeorm';

import {
    ERROR_RESULT_STATUSES,
    ExternalApprovalResult,
} from '../entities/external-approval-result.entity';
import { RESULT_ERROR_WINDOW_SECONDS } from './approval-health-shaping';

export const APPROVALS_SOURCE = 'approvals';

export function toApprovalInboundErrorRow(e: ExternalApprovalResult): InboundErrorRow {
    return {
        id: `${APPROVALS_SOURCE}:${e.id}`,
        source: APPROVALS_SOURCE,
        stream: e.eventType,
        entityId: e.approvalId,
        status: e.status,
        attempts: 1,
        firstFailedAt: e.receivedAt,
        lastError: e.reason,
        updatedAt: e.receivedAt,
        outcome: e.outcome,
        outcomeReason: null,
        replayable: e.status === 'rejected' && e.rawPayload !== null,
        dismissable: false,
    };
}

@Injectable()
export class ApprovalInboundErrorProvider implements InboundErrorProvider, OnModuleInit {
    readonly source = APPROVALS_SOURCE;
    readonly filterFields = {
        source: `'${APPROVALS_SOURCE}'`,
        stream: 'e.eventType',
        entityId: 'e.approvalId',
        status: 'e.status',
        outcome: 'e.outcome',
    };
    readonly sortFields = {
        stream: 'e.eventType',
        entityId: 'e.approvalId',
        status: 'e.status',
        updatedAt: 'e.receivedAt',
    };

    constructor(private readonly connection: TransactionalConnection) {}

    onModuleInit(): void {
        registerInboundErrorProvider(this);
    }

    createQuery(ctx: RequestContext): SelectQueryBuilder<ObjectLiteral> {
        return this.connection
            .getRepository(ctx, ExternalApprovalResult)
            .createQueryBuilder('e')
            .where('e.status IN (:...errorStatuses)', { errorStatuses: ERROR_RESULT_STATUSES })
            .andWhere('e.createdAt >= now() - make_interval(secs => :windowSeconds)', {
                windowSeconds: RESULT_ERROR_WINDOW_SECONDS,
            });
    }

    toRow(entity: ObjectLiteral): InboundErrorRow {
        return toApprovalInboundErrorRow(entity as ExternalApprovalResult);
    }
}
