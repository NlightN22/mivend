import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { CounterpartyService } from '@mivend/plugin-counterparty';
import { findBounded } from 'shared';

import { PartnerCommitment } from '../entities/partner-commitment.entity';
import { PartnerCounterparty } from '../entities/partner-counterparty.entity';
import { PartnerLinkService } from '../partner-link.service';
import { PartnerReadService } from '../partner-read.service';
import { PartnerScopeService } from '../partner-scope.service';
import { PartnerCommitmentError } from './partner-commitment-errors';
import { lineageLinks } from './partner-commitment-lineage';

// Partner visibility and write scope as on the partner card; anything unclear is refused.
@Injectable()
export class PartnerCommitmentAccessService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly partners: PartnerReadService,
        private readonly scopes: PartnerScopeService,
        private readonly links: PartnerLinkService,
        private readonly counterparties: CounterpartyService,
    ) {}

    // A commitment is a partner-wide figure, which a linked caller never gets.
    async isVisible(ctx: RequestContext, partnerId: number): Promise<boolean> {
        if ((await this.scopes.resolve(ctx)).linked) return false;
        return (await this.partners.visibleIds(ctx, [partnerId])).length === 1;
    }

    async readable(ctx: RequestContext, id: number): Promise<PartnerCommitment | null> {
        const row = await this.connection
            .getRepository(ctx, PartnerCommitment)
            .findOne({ where: { id } });
        return row && (await this.isVisible(ctx, row.partnerId)) ? row : null;
    }

    async assertPartnerWritable(ctx: RequestContext, partnerId: number): Promise<void> {
        if (!(await this.isVisible(ctx, partnerId))) throw new PartnerCommitmentError('notFound');
        await this.scopes.assertCanWrite(ctx, { id: partnerId });
        await this.links.assertActive(ctx, partnerId);
    }

    // Every link the partner ever had, closed ones included, for the dated fact.
    linksOf(ctx: RequestContext, partnerId: number): Promise<PartnerCounterparty[]> {
        return findBounded(this.connection.getRepository(ctx, PartnerCounterparty), {
            where: { partnerId },
            order: { counterpartyId: 'ASC', validFrom: 'ASC' },
        });
    }

    // Links the fact of this commitment counts, including those of partners merged away before.
    async factLinks(
        ctx: RequestContext,
        header: PartnerCommitment,
    ): Promise<PartnerCounterparty[]> {
        const holders = [...header.lineage.map(step => step.partnerId), header.partnerId];
        const links = await Promise.all(holders.map(id => this.linksOf(ctx, id)));
        return lineageLinks(header.lineage, links);
    }

    // Counterparty ids of the given set the caller may see.
    async visibleCounterparties(ctx: RequestContext, ids: readonly number[]): Promise<Set<number>> {
        if (ids.length === 0) return new Set();
        const rows = await (await this.counterparties.visibleFilteredQb(ctx, {}))
            .andWhere('c.id IN (:...askedIds)', { askedIds: ids })
            .take(ids.length)
            .getMany();
        return new Set(rows.map(row => Number(row.id)));
    }

    // A whole tree is replaced at once, so the caller needs every counterparty it touches.
    async assertWholeTree(
        ctx: RequestContext,
        partnerId: number,
        treeIds: readonly number[],
    ): Promise<void> {
        const open = (await this.linksOf(ctx, partnerId))
            .filter(link => link.validTo === null)
            .map(link => link.counterpartyId);
        const asked = [...new Set([...open, ...treeIds])];
        const visible = await this.visibleCounterparties(ctx, asked);
        if (visible.size !== asked.length) throw new PartnerCommitmentError('partial');
        for (const id of new Set(treeIds)) {
            const counterparty = await this.counterparties.findOneVisible(ctx, id);
            if (!counterparty) throw new PartnerCommitmentError('partial');
            await this.scopes.assertCounterpartyWritable(ctx, counterparty);
        }
    }
}
