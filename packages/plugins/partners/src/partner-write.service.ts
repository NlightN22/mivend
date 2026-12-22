import { Injectable } from '@nestjs/common';
import { EntityNotFoundError, RequestContext, TransactionalConnection } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';
import { NumberingService } from '@mivend/plugin-numbering';
import { CounterpartyService } from '@mivend/plugin-counterparty';
import { withAggregateLock } from 'shared';

import { Partner } from './entities/partner.entity';
import { entityId } from './entity-id';
import { hasValidTaxId, taxIdDefect } from './partner-population';
import { PartnerCreditInitService } from './partner-credit-init.service';
import { PartnerRefusalError } from './partner-errors';
import { linkLockKey, PartnerLinkService, unlinkLockKey } from './partner-link.service';
import { assertManualCreate, cleanInput, mergeInput } from './partner-rules';
import { PartnerOwnerService } from './owner/partner-owner.service';
import { PartnerScopeService } from './partner-scope.service';
import { PartnerSiteLinkService } from './partner-site-link.service';
import type { PartnerCreateInput, PartnerInput } from './types';

@Injectable()
export class PartnerWriteService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly numbering: NumberingService,
        private readonly scopes: PartnerScopeService,
        private readonly owners: PartnerOwnerService,
        private readonly links: PartnerLinkService,
        private readonly counterparties: CounterpartyService,
        private readonly siteLinks: PartnerSiteLinkService,
        private readonly credit: PartnerCreditInitService,
    ) {}

    // The manual path: the responsible manager is mandatory; the sync and population write their own rows.
    async createManual(ctx: RequestContext, raw: PartnerCreateInput): Promise<Partner> {
        const input = (await this.lacksEditPartners(ctx))
            ? { ...raw, responsibleAdministratorId: await this.scopes.currentAdministratorId(ctx) }
            : raw;
        assertManualCreate(input);
        return this.create(ctx, input);
    }

    // A holder of the narrow create right alone becomes the responsible manager of what they create.
    private async lacksEditPartners(ctx: RequestContext): Promise<boolean> {
        return !ctx.userHasPermissions([CustomPermission.EditPartners.Permission]);
    }

    async create(ctx: RequestContext, input: PartnerCreateInput): Promise<Partner> {
        const counterpartyId = entityId(input.counterpartyId);
        const counterparty = await this.counterparties.findOneVisible(ctx, counterpartyId, true);
        if (!counterparty) throw new EntityNotFoundError('Counterparty', counterpartyId);
        await this.scopes.assertCanCreateFrom(ctx, counterparty);
        if (!hasValidTaxId(counterparty.inn)) {
            throw new PartnerRefusalError('taxIdInvalid', {
                defect: taxIdDefect(counterparty.inn),
            });
        }
        const directSites = await this.siteLinks.directIdsForCreate(
            ctx,
            input.siteIds ?? [],
            counterpartyId,
        );
        const creatorId = await this.scopes.currentAdministratorId(ctx);
        const values = cleanInput({
            name: input.name?.trim() || counterparty.shortName || counterparty.legalName,
            status: input.status,
        });
        // Vendure decodes ID inputs to numbers; the team is a list of strings.
        const chosen = input.responsibleAdministratorId;
        const owner = chosen == null ? creatorId : String(chosen);
        await this.scopes.assertCanOwn(ctx, owner);
        return withAggregateLock(this.connection, ctx, linkLockKey(counterpartyId), async tx => {
            await this.links.assertFree(tx, counterpartyId);
            const number = await this.numbering.next(tx, 'partner');
            const saved = await this.connection
                .getRepository(tx, Partner)
                .save(new Partner({ ...values, number }));
            await this.owners.assignInitial(tx, Number(saved.id), owner, creatorId);
            await this.links.insertOpen(tx, Number(saved.id), counterpartyId, creatorId);
            await this.siteLinks.insertForCreate(tx, Number(saved.id), directSites, creatorId);
            await this.credit.initNew(tx, Number(saved.id));
            return saved;
        });
    }

    async update(ctx: RequestContext, id: number, input: PartnerInput): Promise<Partner> {
        return withAggregateLock(this.connection, ctx, unlinkLockKey(id), async tx => {
            const repo = this.connection.getRepository(tx, Partner);
            const partner = await repo
                .createQueryBuilder('p')
                .setLock('pessimistic_write')
                .where('p.id = :id', { id })
                .getOne();
            if (!partner) throw new EntityNotFoundError('Partner', id);
            if (partner.retiredIntoPartnerId !== null)
                throw new PartnerRefusalError('partnerRetired');
            await this.scopes.assertCanWrite(tx, partner);
            const values = mergeInput(partner, input);
            return repo.save(Object.assign(partner, values));
        });
    }
}
