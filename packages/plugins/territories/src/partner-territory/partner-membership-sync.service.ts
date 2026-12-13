import { Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { RequestContext, TransactionalConnection, UserInputError } from '@vendure/core';
import { PartnerMembershipPort } from '@mivend/plugin-partners';
import { findBounded, lockAggregates } from 'shared';

import { EffectiveDateService } from '../effective-date.service';
import { PartnerTerritoryMember } from '../entities/partner-territory-member.entity';
import { channelLockKey, MEMBER_BATCH_LIMIT } from '../member-limits';
import { ProductSliceService } from '../product/product-slice.service';
import { endMembers } from './partner-member-close';
import { planMerge, planSplit } from './partner-merge-rules';
import { PartnerTerritoryMemberService } from './partner-territory-member.service';

const LOCK_ROUNDS = 4;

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
        const source = await this.lockedSource(ctx, sourceId, day);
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
        const source = await this.lockedSource(ctx, sourceId, day);
        if (source.length === 0) return;
        const rows = planSplit(source, newId, day);
        await this.members.insertLocked(ctx, rows, day);
        await this.refreshProducts(ctx, rows, [sourceId, newId]);
    }

    // Locks only the channels the source has members in, then reads them again under the locks (a new channel is locked too).
    // A member added to a source without any between the read and the commit is an orphan on a retired partner and shows nowhere.
    private async lockedSource(
        ctx: RequestContext,
        sourceId: number,
        day: string,
    ): Promise<PartnerTerritoryMember[]> {
        const locked = new Set<number>();
        let rows = await this.live(ctx, [sourceId], day);
        for (let attempt = 0; attempt < LOCK_ROUNDS; attempt += 1) {
            const missing = [...new Set(rows.map(row => row.channelId))].filter(
                c => !locked.has(c),
            );
            if (missing.length === 0) return rows;
            await lockAggregates(this.connection, ctx, missing.map(channelLockKey));
            missing.forEach(c => locked.add(c));
            rows = await this.live(ctx, [sourceId], day);
        }
        throw new UserInputError('The partner members changed while the structure changed: repeat');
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
