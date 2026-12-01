import { Inject, Injectable } from '@nestjs/common';
import { TransactionalConnection } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { ctxQuery } from 'shared';

import { bodyHash } from './canonical-json';
import { DiscountFactsService } from './discount-facts.service';
import { buildDiscountRequestBody } from './discount-request-body';
import { DEFAULT_SOURCE_ID, EXTERNAL_APPROVALS_OPTIONS, DISCOUNT_APPROVAL_TYPE } from './types';
import type { ExternalApprovalsOptions } from './types';

// Read-only: the last guard before the ERP; the request itself is queued by the sweep.
@Injectable()
export class OrderDiscountGuardService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly facts: DiscountFactsService,
        @Inject(EXTERNAL_APPROVALS_OPTIONS) private readonly options: ExternalApprovalsOptions,
    ) {}

    async blocksSend(ctx: RequestContext, orderId: number | string): Promise<boolean> {
        const loaded = await this.facts.load(ctx, orderId);
        if (loaded.outcome === 'none') return false;
        if (loaded.outcome === 'decision') return true;
        const [latest] = await ctxQuery<
            Array<{ bodyHash: string; status: string; outcome: string | null; withdrawn: boolean }>
        >(
            this.connection,
            ctx,
            `SELECT "bodyHash", status, outcome, ("cancelKey" IS NOT NULL) AS withdrawn FROM external_approval_request
              WHERE "orderUuid" = $1 AND "approvalType" = $2 ORDER BY version DESC LIMIT 1`,
            [loaded.orderUuid, DISCOUNT_APPROVAL_TYPE],
        );
        const current = bodyHash(
            buildDiscountRequestBody(loaded.facts, 0, {
                sourceId: this.options.sourceId ?? DEFAULT_SOURCE_ID,
                managerPublicUrl: this.options.managerPublicUrl,
            }),
        );
        const settled =
            latest?.withdrawn !== true &&
            (latest?.outcome === 'approved' || latest?.status === 'not-required');
        return !(latest?.bodyHash === current && settled);
    }
}
