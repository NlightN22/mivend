import { Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { RequestContext, TransactionalConnection, UserInputError } from '@vendure/core';
import { PartnerMembershipPort } from '@mivend/plugin-partners';
import { ctxQueryBounded, findBounded, lockAggregates } from 'shared';

import { EffectiveDateService } from '../effective-date.service';
import { PartnerTerritoryMember } from '../entities/partner-territory-member.entity';
import { channelLockKey, MEMBER_BATCH_LIMIT } from '../member-limits';
import { ProductSliceService } from '../product/product-slice.service';
import { endMembers } from './partner-member-close';
import { planMerge, planSplit } from './partner-merge-rules';
import { PartnerTerritoryMemberService } from './partner-territory-member.service';

const CHANNELS_CEILING = 1_000;

// Merge and split keep territory membership with the partners: the structure service has taken the partner
// locks, the channel locks come here (partner locks first, then channels), and members are read under them.
@Injectable()
export class PartnerMembershipSyncService implements OnApplicationBootstrap {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly port: PartnerMembershipPort,
        private readonly members: PartnerTerritoryMemberService,
        private readonly slices: ProductSliceService,
        private readonly dates: EffectiveDateService,
    ) {}

    onApplicationBootstrap(): void {
        this.port.register({
            merge: (ctx, source, target) => this.merge(ctx, source, target),
            split: (ctx, source, created) => this.split(ctx, source, created),
        });
    }

    async merge(ctx: RequestContext, sourceId: number, targetId: number): Promise<void> {
        const day = this.dates.today();
        await this.lockChannels(ctx);
        const source = await this.live(ctx, [sourceId], day);
        if (source.length === 0) return;
        const target = await this.live(ctx, [targetId], day);
        const plan = planMerge(source, target, targetId, day);
        if (plan.conflicts.length > 0) {
            const first = plan.conflicts[0];
            throw new UserInputError(
                `Both partners are in different territories of channel ${first.channelId} (${first.sourceTerritoryId} and ${first.targetTerritoryId}); resolve it first`,
            );
        }
        await this.members.insertLocked(ctx, plan.toAdd, day);
        await endMembers(this.connection, ctx, source, day);
        await this.refreshProducts(ctx, [...source, ...plan.toAdd], [sourceId, targetId]);
    }

    async split(ctx: RequestContext, sourceId: number, newId: number): Promise<void> {
        const day = this.dates.today();
        await this.lockChannels(ctx);
        const source = await this.live(ctx, [sourceId], day);
        if (source.length === 0) return;
        const rows = planSplit(source, newId, day);
        await this.members.insertLocked(ctx, rows, day);
        await this.refreshProducts(ctx, rows, [sourceId, newId]);
    }

    private async lockChannels(ctx: RequestContext): Promise<void> {
        const channels = await ctxQueryBounded<{ id: number }>(
            this.connection,
            ctx,
            'SELECT id FROM sales_channel',
            [],
            CHANNELS_CEILING,
        );
        await lockAggregates(
            this.connection,
            ctx,
            channels.map(channel => channelLockKey(Number(channel.id))),
        );
    }

    private async live(
        ctx: RequestContext,
        partnerIds: number[],
        day: string,
    ): Promise<PartnerTerritoryMember[]> {
        const rows = await findBounded(
            this.connection.getRepository(ctx, PartnerTerritoryMember),
            { where: partnerIds.map(partnerId => ({ partnerId })) },
            MEMBER_BATCH_LIMIT * 20,
        );
        return rows.filter(row => row.validTo === null || row.validTo > day);
    }

    private async refreshProducts(
        ctx: RequestContext,
        touched: ReadonlyArray<{ territoryId: number; kind: string }>,
        partnerIds: number[],
    ): Promise<void> {
        const territories = new Set(
            touched.filter(m => m.kind === 'product').map(m => m.territoryId),
        );
        for (const territoryId of [...territories].sort((a, b) => a - b)) {
            await this.slices.refresh(ctx, territoryId, partnerIds);
        }
    }
}
