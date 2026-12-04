import { Inject } from '@nestjs/common';
import { Parent, ResolveField, Resolver } from '@nestjs/graphql';
import { Ctx, RequestContext, TransactionalConnection } from '@vendure/core';
import type { ReservationTermRequest } from '@mivend/plugin-reservation';
import { gql } from 'graphql-tag';
import { ctxQuery } from 'shared';

import { approvalCardUrl } from '../list/approval-card-url';
import { EXTERNAL_APPROVALS_OPTIONS } from '../types';
import type { ExternalApprovalsOptions } from '../types';

export const reservationTermUrlSchema = gql`
    extend type ReservationTermRequest {
        "Card in the approvals service; null until the service has answered with an approval id."
        approvalUrl: String
    }
`;

// Reachable only through a ReservationTermRequest, which is already read under the order scope.
@Resolver('ReservationTermRequest')
export class ReservationTermUrlResolver {
    constructor(
        private readonly connection: TransactionalConnection,
        @Inject(EXTERNAL_APPROVALS_OPTIONS) private readonly options: ExternalApprovalsOptions,
    ) {}

    @ResolveField()
    async approvalUrl(
        @Ctx() ctx: RequestContext,
        @Parent() request: ReservationTermRequest,
    ): Promise<string | null> {
        // unbounded-ok: (termRequestId, documentVersion) names one outbox row of the request.
        const [row] = await ctxQuery<Array<{ approvalId: string | null }>>(
            this.connection,
            ctx,
            `SELECT "approvalId" FROM external_reservation_approval_request
              WHERE "termRequestId" = $1 AND "documentVersion" = $2`,
            [request.id, request.version],
        );
        return approvalCardUrl(this.options.baseUrl, row?.approvalId);
    }
}
