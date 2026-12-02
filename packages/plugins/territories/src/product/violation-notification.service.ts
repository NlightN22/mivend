import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { NotificationSender } from '@mivend/plugin-notification';
import { ctxQueryBounded } from 'shared';

import type { ViolationFinding } from './violation-rules';

export const PRODUCT_VIOLATION_NOTIFICATION_TYPE = 'territory.product-violation';

const RECIPIENT_CEILING = 50;

const TEXT: Record<ViolationFinding['type'], string> = {
    overlap: 'would overlap with another product territory for a counterparty',
    lost: 'no longer cover',
    over_limit: 'exceeds a size limit after an ERP classification change',
};

// Heads and current assignees of the territories involved, once per new violation (the caller sends only for inserted rows).
@Injectable()
export class ViolationNotificationService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly sender: NotificationSender,
    ) {}

    async notify(
        ctx: RequestContext,
        violationUuid: string,
        territoryName: string,
        finding: ViolationFinding,
    ): Promise<void> {
        const ids = [finding.territoryId, finding.otherTerritoryId].filter(
            (id): id is number => id !== null,
        );
        const rows = await ctxQueryBounded<{ administratorId: string }>(
            this.connection,
            ctx,
            `SELECT "headAdministratorId" AS "administratorId" FROM territory WHERE id = ANY($1)
             UNION SELECT "administratorId" FROM territory_assignee
             WHERE "territoryId" = ANY($1) AND "validFrom" <= CURRENT_DATE
               AND ("validTo" IS NULL OR "validTo" > CURRENT_DATE)`,
            [ids],
            RECIPIENT_CEILING,
        );
        const subject =
            finding.type === 'lost'
                ? `${finding.productCount} products ${TEXT.lost} territory ${territoryName} and fall to the primary territory`
                : `Territory ${territoryName} ${TEXT[finding.type]}`;
        for (const { administratorId } of rows) {
            await this.sender.send(ctx, {
                recipientType: 'administrator',
                recipientId: administratorId,
                kind: 'warning',
                sourceType: PRODUCT_VIOLATION_NOTIFICATION_TYPE,
                sourceId: violationUuid,
                title: 'Product territory coverage violation',
                message: subject,
            });
        }
    }
}
