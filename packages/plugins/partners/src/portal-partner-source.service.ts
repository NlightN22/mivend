import { Injectable, OnModuleInit } from '@nestjs/common';
import { ID } from '@vendure/common/lib/shared-types';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { PortalPartnerGate } from '@mivend/plugin-counterparty';
import { ctxQuery, withAggregateLock } from 'shared';

import { linkLockKey } from './partner-link.service';

// A current partner is an open link whose partner is not retired.
const currentPartnerSql = (alias: string): string => `EXISTS (SELECT 1 FROM partner_counterparty pc
    JOIN partner p ON p.id = pc."partnerId" WHERE pc."counterpartyId" = ${alias}.id
    AND pc."validTo" IS NULL AND p."retiredIntoPartnerId" IS NULL)`;

@Injectable()
export class PortalPartnerSourceService implements OnModuleInit {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly gate: PortalPartnerGate,
    ) {}

    onModuleInit(): void {
        this.gate.register({
            currentPartnerSql,
            hasCurrentPartner: (ctx, counterpartyId, options) =>
                options.lock
                    ? withAggregateLock(
                          this.connection,
                          ctx,
                          linkLockKey(Number(counterpartyId)),
                          tx => this.read(tx, counterpartyId),
                      )
                    : this.read(ctx, counterpartyId),
        });
    }

    private async read(ctx: RequestContext, counterpartyId: ID): Promise<boolean> {
        const rows = await ctxQuery<unknown[]>(
            this.connection,
            ctx,
            `SELECT 1 FROM partner_counterparty pc JOIN partner p ON p.id = pc."partnerId"
             WHERE pc."counterpartyId" = $1 AND pc."validTo" IS NULL
               AND p."retiredIntoPartnerId" IS NULL LIMIT 1`,
            [Number(counterpartyId)],
        );
        return rows.length > 0;
    }
}
