import { Injectable } from '@nestjs/common';
import { EntityNotFoundError, RequestContext, TransactionalConnection } from '@vendure/core';
import { CounterpartyService } from '@mivend/plugin-counterparty';
import { withAggregateLock } from 'shared';

import { todayIso } from './date-today';
import { Partner } from './entities/partner.entity';
import { PartnerCounterparty } from './entities/partner-counterparty.entity';
import { PartnerRefusalError } from './partner-errors';
import { periodsOverlap } from './partner-rules';
import { PartnerScopeService } from './partner-scope.service';

// The link is the only place that decides membership; changes count from today, no backdating.
@Injectable()
export class PartnerLinkService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly scopes: PartnerScopeService,
        private readonly counterparties: CounterpartyService,
    ) {}

    async link(ctx: RequestContext, partnerId: number, counterpartyId: number): Promise<void> {
        const partner = await this.loadWritable(ctx, partnerId);
        const counterparty = await this.counterparties.findOneVisible(ctx, counterpartyId);
        const administratorId = await this.scopes.currentAdministratorId(ctx);
        if (!counterparty) throw new EntityNotFoundError('Counterparty', counterpartyId);
        await withAggregateLock(
            this.connection,
            ctx,
            `partner-link:${counterpartyId}`,
            async tx => {
                const repo = this.connection.getRepository(tx, PartnerCounterparty);
                const day = todayIso();
                const rows = await repo.find({ where: { counterpartyId }, take: 1000 });
                const candidate = { validFrom: day, validTo: null };
                if (rows.some(row => periodsOverlap(row, candidate))) {
                    throw new PartnerRefusalError('counterpartyLinked');
                }
                await repo.insert({
                    partnerId: Number(partner.id),
                    counterpartyId,
                    validFrom: day,
                    validTo: null,
                    createdByAdministratorId: administratorId,
                });
            },
        );
    }

    async unlink(ctx: RequestContext, partnerId: number, counterpartyId: number): Promise<void> {
        await this.loadWritable(ctx, partnerId);
        await withAggregateLock(
            this.connection,
            ctx,
            `partner-link:${counterpartyId}`,
            async tx => {
                const repo = this.connection.getRepository(tx, PartnerCounterparty);
                const day = todayIso();
                const rows = await repo.find({ where: { partnerId, counterpartyId }, take: 1000 });
                const open = rows.find(row => row.validTo === null);
                if (!open) throw new PartnerRefusalError('counterpartyNotLinked');
                if (open.validFrom >= day) await repo.delete(open.id);
                else await repo.update(open.id, { validTo: day });
            },
        );
    }

    private async loadWritable(ctx: RequestContext, id: number): Promise<Partner> {
        const partner = await this.connection.getRepository(ctx, Partner).findOneBy({ id });
        if (!partner) throw new EntityNotFoundError('Partner', id);
        await this.scopes.assertCanWrite(ctx, partner);
        return partner;
    }
}
