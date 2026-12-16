import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery } from 'shared';

import { PartnerStructureLogService } from '../partner-structure-log.service';

export const RETIRE_EMPTY_REASON = 'no-open-counterparty';

const HAS_OPEN_LINK = `EXISTS (SELECT 1 FROM partner_counterparty l WHERE l."partnerId" = p.id AND l."validTo" IS NULL)`;

// Callers hold the partner's unlink lock; every change here is guarded in SQL and journaled in the same transaction.
@Injectable()
export class PartnerDeactivationService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly log: PartnerStructureLogService,
    ) {}

    async retireEmpty(ctx: RequestContext, partnerId: number): Promise<boolean> {
        const rows = await ctxQuery<Array<{ id: number }>>(
            this.connection,
            ctx,
            `WITH upd AS (UPDATE partner p SET status = 'inactive', "updatedAt" = now()
              WHERE p.id = $1 AND p.status = 'active' AND p."retiredIntoPartnerId" IS NULL AND NOT ${HAS_OPEN_LINK}
              RETURNING p.id) SELECT id FROM upd`,
            [partnerId],
        );
        if (rows.length === 0) return false;
        await this.log.record(ctx, {
            operation: 'retire-empty',
            reason: RETIRE_EMPTY_REASON,
            partnerIds: [partnerId],
            counterpartyIds: [],
        });
        return true;
    }

    // A new open link to an active counterparty brings an emptied partner back.
    async reactivateLinked(ctx: RequestContext, partnerId: number): Promise<boolean> {
        const rows = await ctxQuery<Array<{ id: number }>>(
            this.connection,
            ctx,
            `WITH upd AS (UPDATE partner p SET status = 'active', "updatedAt" = now()
              WHERE p.id = $1 AND p.status = 'inactive' AND p."retiredIntoPartnerId" IS NULL
                AND EXISTS (SELECT 1 FROM partner_counterparty l JOIN counterparty c ON c.id = l."counterpartyId"
                             WHERE l."partnerId" = p.id AND l."validTo" IS NULL AND c."isActive")
                AND EXISTS (SELECT 1 FROM partner_structure_log g
                             WHERE g.operation = 'retire-empty' AND g."partnerIds" @> ARRAY[p.id]::int[])
              RETURNING p.id) SELECT id FROM upd`,
            [partnerId],
        );
        if (rows.length === 0) return false;
        await this.log.record(ctx, {
            operation: 'reactivate-linked',
            reason: 'counterparty-linked',
            partnerIds: [partnerId],
            counterpartyIds: [],
        });
        return true;
    }
}
