import { Injectable } from '@nestjs/common';
import { EntityNotFoundError, RequestContext, TransactionalConnection } from '@vendure/core';
import { CounterpartyService, TradingPoint } from '@mivend/plugin-counterparty';
import { withAggregateLock } from 'shared';
import { IsNull } from 'typeorm';

import { todayIso } from './date-today';
import { Partner } from './entities/partner.entity';
import { PartnerCounterparty } from './entities/partner-counterparty.entity';
import { PartnerSite } from './entities/partner-site.entity';
import { PartnerRefusalError } from './partner-errors';
import { PartnerLinkService, unlinkLockKey } from './partner-link.service';
import { PartnerScopeService } from './partner-scope.service';

export const siteLinkLockKey = (partnerId: number, siteId: number): string =>
    `partner-site:${partnerId}:${siteId}`;

// "A partner has at least one site" is enforced later, with the migration of trading points; unlinking the last one is allowed now.
@Injectable()
export class PartnerSiteLinkService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly scopes: PartnerScopeService,
        private readonly counterparties: CounterpartyService,
        private readonly partnerLinks: PartnerLinkService,
    ) {}

    async link(ctx: RequestContext, partnerId: number, siteId: number): Promise<void> {
        await this.loadWritable(ctx, partnerId);
        const site = await this.connection.getRepository(ctx, TradingPoint).findOneBy({
            id: String(siteId),
        });
        const owner = site
            ? await this.counterparties.findOneVisible(ctx, Number(site.counterpartyId))
            : null;
        if (!site || !owner) throw new EntityNotFoundError('Site', siteId);
        await this.scopes.assertCounterpartyWritable(ctx, owner);
        const administratorId = await this.scopes.currentAdministratorId(ctx);
        await withAggregateLock(this.connection, ctx, unlinkLockKey(partnerId), tx =>
            withAggregateLock(
                this.connection,
                tx,
                siteLinkLockKey(partnerId, siteId),
                async inner => {
                    await this.partnerLinks.assertActive(inner, partnerId);
                    const repo = this.connection.getRepository(inner, PartnerSite);
                    if (await repo.findOneBy({ partnerId, siteId, validTo: IsNull() })) {
                        throw new PartnerRefusalError('siteLinked');
                    }
                    if (await this.isDerived(inner, partnerId, siteId)) {
                        throw new PartnerRefusalError('siteDerived');
                    }
                    await repo.insert({
                        partnerId,
                        siteId,
                        validFrom: todayIso(),
                        validTo: null,
                        createdByAdministratorId: administratorId,
                    });
                },
            ),
        );
    }

    async unlink(ctx: RequestContext, partnerId: number, siteId: number): Promise<void> {
        await this.loadWritable(ctx, partnerId);
        await withAggregateLock(this.connection, ctx, unlinkLockKey(partnerId), tx =>
            withAggregateLock(
                this.connection,
                tx,
                siteLinkLockKey(partnerId, siteId),
                async inner => {
                    await this.partnerLinks.assertActive(inner, partnerId);
                    const repo = this.connection.getRepository(inner, PartnerSite);
                    const open = (
                        await repo.find({ where: { partnerId, siteId }, take: 1000 })
                    ).find(row => row.validTo === null);
                    if (!open) {
                        const derived = await this.isDerived(inner, partnerId, siteId);
                        throw new PartnerRefusalError(derived ? 'siteDerived' : 'siteNotLinked');
                    }
                    const day = todayIso();
                    if (open.validFrom >= day) await repo.remove(open);
                    else await repo.save(Object.assign(open, { validTo: day }));
                },
            ),
        );
    }

    // Read under the partner lock, which every counterparty link writer of this partner takes first.
    private async isDerived(
        ctx: RequestContext,
        partnerId: number,
        siteId: number,
    ): Promise<boolean> {
        const site = await this.connection
            .getRepository(ctx, TradingPoint)
            .findOne({ where: { id: String(siteId) }, select: { id: true, counterpartyId: true } });
        if (!site) return false;
        return this.connection.getRepository(ctx, PartnerCounterparty).existsBy({
            partnerId,
            counterpartyId: Number(site.counterpartyId),
            validTo: IsNull(),
        });
    }

    private async loadWritable(ctx: RequestContext, id: number): Promise<Partner> {
        const partner = await this.connection.getRepository(ctx, Partner).findOneBy({ id });
        if (!partner) throw new EntityNotFoundError('Partner', id);
        await this.scopes.assertCanWrite(ctx, partner);
        return partner;
    }
}
