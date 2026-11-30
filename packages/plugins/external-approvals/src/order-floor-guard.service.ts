import { Inject, Injectable } from '@nestjs/common';
import { TransactionalConnection } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { ctxQuery, MANAGER_OVERRIDE_APPROVAL_CODE } from 'shared';

import { bodyHash } from './canonical-json';
import { FloorFactsService } from './floor-facts.service';
import { buildFloorRequestBody } from './floor-request-body';
import { DEFAULT_SOURCE_ID, EXTERNAL_APPROVALS_OPTIONS, FLOOR_APPROVAL_TYPE } from './types';
import type { ExternalApprovalsOptions } from './types';

// Read-only: the last guard before the ERP; the request itself is queued by the sweep.
@Injectable()
export class OrderFloorGuardService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly facts: FloorFactsService,
        @Inject(EXTERNAL_APPROVALS_OPTIONS) private readonly options: ExternalApprovalsOptions,
    ) {}

    async blocksSend(ctx: RequestContext, orderId: number | string): Promise<boolean> {
        const loaded = await this.facts.load(ctx, orderId);
        if (loaded.outcome === 'none') return false;
        if (
            loaded.approvalState === 'APPROVED' &&
            loaded.approvalReason === MANAGER_OVERRIDE_APPROVAL_CODE
        ) {
            return false;
        }
        if (loaded.outcome === 'decision') return true;
        const [latest] = await ctxQuery<
            Array<{ bodyHash: string; status: string; outcome: string | null }>
        >(
            this.connection,
            ctx,
            `SELECT "bodyHash", status, outcome FROM external_approval_request
              WHERE "orderUuid" = $1 AND "approvalType" = $2 ORDER BY version DESC LIMIT 1`,
            [loaded.orderUuid, FLOOR_APPROVAL_TYPE],
        );
        const current = bodyHash(
            buildFloorRequestBody(loaded.facts, 0, {
                sourceId: this.options.sourceId ?? DEFAULT_SOURCE_ID,
                managerPublicUrl: this.options.managerPublicUrl,
            }),
        );
        const settled = latest?.outcome === 'approved' || latest?.status === 'not-required';
        return !(latest?.bodyHash === current && settled);
    }
}
