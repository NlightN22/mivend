import { Injectable, OnModuleInit } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { CounterpartyDeactivationPort } from '@mivend/plugin-counterparty';
import { ctxQuery, withAggregateLock } from 'shared';
import { IsNull } from 'typeorm';

import { PartnerCounterparty } from './entities/partner-counterparty.entity';
import { PartnerEmptyPort } from './empty/partner-empty.port';
import { linkLockKey, PartnerLinkService, unlinkLockKey } from './partner-link.service';
import { PartnerStructureLogService } from './partner-structure-log.service';

export const INACTIVE_LINK_REASON = 'counterparty-inactive';
const ATTEMPTS = 3;

// The ERP marks a counterparty for deletion: its open partner link ends today and the structure log says so.
// Locks: the partner's, then the counterparty's link lock, as every structure writer does.
@Injectable()
export class PartnerInactiveLinksService implements OnModuleInit {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly links: PartnerLinkService,
        private readonly log: PartnerStructureLogService,
        private readonly deactivation: CounterpartyDeactivationPort,
        private readonly empty: PartnerEmptyPort,
    ) {}

    onModuleInit(): void {
        this.deactivation.register(async (ctx, counterpartyId) => {
            await this.closeIfInactive(ctx, counterpartyId, INACTIVE_LINK_REASON);
        });
    }

    // Idempotent: nothing open, or the counterparty is active again, changes nothing. Returns whether a link was closed.
    async closeIfInactive(
        ctx: RequestContext,
        counterpartyId: number,
        reason: string,
    ): Promise<boolean> {
        for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
            const hint = await this.openLink(ctx, counterpartyId);
            if (!hint) return false;
            const outcome = await withAggregateLock(
                this.connection,
                ctx,
                unlinkLockKey(hint.partnerId),
                tx =>
                    withAggregateLock(
                        this.connection,
                        tx,
                        linkLockKey(counterpartyId),
                        async inner => {
                            const open = await this.openLink(inner, counterpartyId);
                            if (!open) return 'none';
                            if (open.partnerId !== hint.partnerId) return 'moved';
                            if (!(await this.isInactive(inner, counterpartyId))) return 'none';
                            await this.links.closeOpen(inner, open);
                            await this.log.record(inner, {
                                operation: 'close-inactive',
                                reason,
                                partnerIds: [open.partnerId],
                                counterpartyIds: [counterpartyId],
                            });
                            await this.empty.evaluate(inner, open.partnerId, {
                                dryRun: false,
                                allowTask: true,
                            });
                            return 'closed';
                        },
                    ),
            );
            if (outcome !== 'moved') return outcome === 'closed';
        }
        return false;
    }

    private openLink(
        ctx: RequestContext,
        counterpartyId: number,
    ): Promise<PartnerCounterparty | null> {
        return this.connection
            .getRepository(ctx, PartnerCounterparty)
            .findOne({ where: { counterpartyId, validTo: IsNull() } });
    }

    private async isInactive(ctx: RequestContext, counterpartyId: number): Promise<boolean> {
        const rows = await ctxQuery<Array<{ isActive: boolean }>>(
            this.connection,
            ctx,
            `SELECT "isActive" FROM counterparty WHERE id = $1`,
            [counterpartyId],
        );
        return rows.length > 0 && !rows[0].isActive;
    }
}
