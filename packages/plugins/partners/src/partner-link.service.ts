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

export const linkLockKey = (counterpartyId: number): string => `partner-link:${counterpartyId}`;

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
        await this.scopes.assertCounterpartyWritable(ctx, counterparty);
        await withAggregateLock(this.connection, ctx, linkLockKey(counterpartyId), async tx => {
            await this.assertFree(tx, counterpartyId);
            await this.insertOpen(tx, Number(partner.id), counterpartyId, administratorId);
        });
    }

    async assertFree(ctx: RequestContext, counterpartyId: number): Promise<void> {
        const rows = await this.connection
            .getRepository(ctx, PartnerCounterparty)
            .find({ where: { counterpartyId }, take: 1000 });
        const candidate = { validFrom: todayIso(), validTo: null };
        if (rows.some(row => periodsOverlap(row, candidate))) {
            throw new PartnerRefusalError('counterpartyLinked');
        }
    }

    async insertOpen(
        ctx: RequestContext,
        partnerId: number,
        counterpartyId: number,
        administratorId: string | null,
    ): Promise<void> {
        await this.connection.getRepository(ctx, PartnerCounterparty).insert({
            partnerId,
            counterpartyId,
            validFrom: todayIso(),
            validTo: null,
            createdByAdministratorId: administratorId,
        });
    }

    async unlink(ctx: RequestContext, partnerId: number, counterpartyId: number): Promise<void> {
        await this.loadWritable(ctx, partnerId);
        await withAggregateLock(this.connection, ctx, `partner-unlink:${partnerId}`, tx =>
            withAggregateLock(this.connection, tx, linkLockKey(counterpartyId), async inner => {
                const repo = this.connection.getRepository(inner, PartnerCounterparty);
                const day = todayIso();
                const rows = await repo.find({ where: { partnerId }, take: 1000 });
                const open = rows.find(
                    row => row.counterpartyId === counterpartyId && row.validTo === null,
                );
                if (!open) throw new PartnerRefusalError('counterpartyNotLinked');
                if (rows.filter(row => row.validTo === null).length <= 1) {
                    throw new PartnerRefusalError('lastCounterparty');
                }
                if (open.validFrom >= day) await repo.remove(open);
                else await repo.save(Object.assign(open, { validTo: day }));
            }),
        );
    }

    private async loadWritable(ctx: RequestContext, id: number): Promise<Partner> {
        const partner = await this.connection.getRepository(ctx, Partner).findOneBy({ id });
        if (!partner) throw new EntityNotFoundError('Partner', id);
        await this.scopes.assertCanWrite(ctx, partner);
        return partner;
    }
}
