import { Injectable } from '@nestjs/common';
import { EntityNotFoundError, RequestContext, TransactionalConnection } from '@vendure/core';
import { CounterpartyService, TradingPoint } from '@mivend/plugin-counterparty';
import { withAggregateLock } from 'shared';
import { In, IsNull } from 'typeorm';

import { todayIso } from './date-today';
import { Partner } from './entities/partner.entity';
import { PartnerCounterparty } from './entities/partner-counterparty.entity';
import { PartnerSite } from './entities/partner-site.entity';
import { entityId } from './entity-id';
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

    // Sites of the first counterparty are derived already; the others need a direct link. Visibility is the caller's own.
    async directIdsForCreate(
        ctx: RequestContext,
        siteIds: string[],
        counterpartyId: number,
    ): Promise<number[]> {
        const unique = [...new Set(siteIds.map(entityId))];
        if (!unique.length) return [];
        const sites = await this.connection.getRepository(ctx, TradingPoint).find({
            where: { id: In(unique.map(String)) },
            select: { id: true, counterpartyId: true },
            take: unique.length,
        });
        const owners = new Map<
            number,
            Awaited<ReturnType<CounterpartyService['findOneVisible']>>
        >();
        for (const id of unique) {
            const site = sites.find(row => Number(row.id) === id);
            if (!site) throw new EntityNotFoundError('Site', id);
            const ownerId = Number(site.counterpartyId);
            if (!owners.has(ownerId)) {
                owners.set(ownerId, await this.counterparties.findOneVisible(ctx, ownerId));
            }
            const owner = owners.get(ownerId);
            if (!owner) throw new EntityNotFoundError('Site', id);
            if (ownerId !== counterpartyId)
                await this.scopes.assertCounterpartyWritable(ctx, owner);
        }
        return unique.filter(
            id =>
                Number(sites.find(row => Number(row.id) === id)?.counterpartyId) !== counterpartyId,
        );
    }

    // The partner is new and invisible to others until commit, so no site lock is needed.
    async insertForCreate(
        ctx: RequestContext,
        partnerId: number,
        siteIds: number[],
        administratorId: string | null,
    ): Promise<void> {
        if (!siteIds.length) return;
        await this.connection.getRepository(ctx, PartnerSite).insert(
            siteIds.map(siteId => ({
                partnerId,
                siteId,
                validFrom: todayIso(),
                validTo: null,
                createdByAdministratorId: administratorId,
            })),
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
