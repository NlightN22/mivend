import { Injectable } from '@nestjs/common';
import {
    EntityNotFoundError,
    ForbiddenError,
    RequestContext,
    TransactionalConnection,
} from '@vendure/core';
import { PriceTypeAccessService } from '@mivend/plugin-access-control';
import { ctxQuery, withAggregateLock } from 'shared';

import { Partner } from './entities/partner.entity';
import { PartnerRefusalError } from './partner-errors';
import { PartnerScopeService } from './partner-scope.service';
import { PartnerStructureLogService } from './partner-structure-log.service';

// The price type lives on the partner in mivend only; nothing here is sent to the ERP.
@Injectable()
export class PartnerPriceTypeService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly scopes: PartnerScopeService,
        private readonly log: PartnerStructureLogService,
        private readonly priceTypes: PriceTypeAccessService,
    ) {}

    async set(
        ctx: RequestContext,
        partnerId: number,
        priceTypeId: string | null,
        reason: string,
    ): Promise<void> {
        if (!reason.trim()) throw new PartnerRefusalError('reasonRequired');
        const next = priceTypeId === null ? null : await this.sellingType(ctx, priceTypeId);
        await withAggregateLock(
            this.connection,
            ctx,
            `partner-price-type:${partnerId}`,
            async tx => {
                const repo = this.connection.getRepository(tx, Partner);
                const partner = await repo
                    .createQueryBuilder('p')
                    .setLock('pessimistic_write')
                    .where('p.id = :partnerId', { partnerId })
                    .getOne();
                if (!partner) throw new EntityNotFoundError('Partner', partnerId);
                if (partner.retiredIntoPartnerId !== null)
                    throw new PartnerRefusalError('partnerRetired');
                await this.scopes.assertCanWrite(tx, partner);
                const from = partner.priceTypeId === null ? null : String(partner.priceTypeId);
                if (from === next) throw new PartnerRefusalError('priceTypeUnchanged');
                partner.priceTypeId = next === null ? null : Number(next);
                await repo.save(partner);
                await this.log.record(tx, {
                    operation: 'price-type-change',
                    reason: reason.trim(),
                    partnerIds: [partnerId],
                    counterpartyIds: [],
                    details: { priceTypeFromId: from, priceTypeToId: next },
                });
            },
        );
    }

    // An active selling type the caller is allowed to see; a purchase or confidential type is never offered.
    private async sellingType(ctx: RequestContext, id: string): Promise<string> {
        const rows = await ctxQuery<Array<{ code: string }>>(
            this.connection,
            ctx,
            `SELECT code FROM price_type WHERE id::text = $1 AND "isActive" = true AND "isPurchase" = false LIMIT 1`,
            [id],
        );
        const code = rows[0]?.code;
        if (!code) throw new PartnerRefusalError('priceTypeUnknown');
        if (!(await this.priceTypes.isCodeAllowed(ctx, code))) throw new ForbiddenError();
        return id;
    }
}
