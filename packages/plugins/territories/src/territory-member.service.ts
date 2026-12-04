import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection, UserInputError } from '@vendure/core';
import { CounterpartyService } from '@mivend/plugin-counterparty';
import { findBounded, getManyBounded, withAggregateLock } from 'shared';
import { In } from 'typeorm';

import { findOverlap } from './date-rules';
import { EffectiveDateService } from './effective-date.service';
import { Territory } from './entities/territory.entity';
import { TerritoryMember } from './entities/territory-member.entity';
import { closeMembers } from './member-close';
import { MEMBER_BATCH_LIMIT } from './member-limits';
import { ProductSliceService } from './product/product-slice.service';
import { TerritoryRefusalError } from './territory-errors';
import { TerritoryScopeService } from './territory-scope.service';

export { MEMBER_BATCH_LIMIT };
export const channelLockKey = (channelId: number): string => `territory-channel:${channelId}`;

function uniqueIds(ids: readonly number[]): number[] {
    const unique = [...new Set(ids)];
    if (unique.length === 0) throw new UserInputError('Choose at least one counterparty');
    if (unique.length > MEMBER_BATCH_LIMIT) {
        throw new UserInputError(`At most ${MEMBER_BATCH_LIMIT} counterparties per request`);
    }
    if (unique.some(id => !Number.isInteger(id) || id < 1)) {
        throw new UserInputError('Invalid counterparty id');
    }
    return unique;
}

@Injectable()
export class TerritoryMemberService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly scopes: TerritoryScopeService,
        private readonly counterparties: CounterpartyService,
        private readonly slices: ProductSliceService,
        private readonly dates: EffectiveDateService,
    ) {}

    async add(
        ctx: RequestContext,
        territoryId: number,
        counterpartyIds: readonly number[],
    ): Promise<TerritoryMember[]> {
        const ids = uniqueIds(counterpartyIds);
        const { channelId } = await this.scopes.loadWritable(ctx, territoryId);
        return withAggregateLock(this.connection, ctx, channelLockKey(channelId), async txCtx => {
            const territory = await this.reloadActive(txCtx, territoryId);
            return this.addLocked(
                txCtx,
                territoryId,
                ids,
                await this.startDay(txCtx, territory, ids),
            );
        });
    }

    // A first assignment counts from today; a product range waits for the next plan period.
    startDay(ctx: RequestContext, territory: Territory, ids: readonly number[]): Promise<string> {
        return territory.type === 'product'
            ? this.dates.productBoundary(ctx, territory, ids)
            : Promise.resolve(this.dates.today());
    }

    // What the portal shows before a change that waits for the next plan period; the write recomputes it.
    async nextEffectiveDate(
        ctx: RequestContext,
        territoryId: number,
        counterpartyIds: readonly number[] | null,
    ): Promise<string> {
        const territory = await this.scopes.loadWritable(ctx, territoryId);
        if (territory.type !== 'product') return this.dates.boundary(ctx, [territoryId]);
        const ids = counterpartyIds?.length ? uniqueIds(counterpartyIds) : null;
        return this.dates.productBoundary(ctx, territory, ids);
    }

    // The caller holds the channel lock inside a transaction.
    async addLocked(
        txCtx: RequestContext,
        territoryId: number,
        ids: readonly number[],
        validFrom: string,
    ): Promise<TerritoryMember[]> {
        const saved = await this.insertLocked(txCtx, territoryId, ids, validFrom);
        await this.refreshSlices(txCtx, saved, ids);
        return saved;
    }

    // Any number of ids in one locked transaction, checked and saved in batches; the slices refresh once for the set.
    async addAllLocked(
        txCtx: RequestContext,
        territoryId: number,
        ids: readonly number[],
        validFrom: string,
    ): Promise<number> {
        const saved: TerritoryMember[] = [];
        for (let start = 0; start < ids.length; start += MEMBER_BATCH_LIMIT) {
            const batch = ids.slice(start, start + MEMBER_BATCH_LIMIT);
            saved.push(...(await this.insertLocked(txCtx, territoryId, batch, validFrom)));
        }
        await this.refreshSlices(txCtx, saved, ids);
        return saved.length;
    }

    private async refreshSlices(
        txCtx: RequestContext,
        saved: readonly TerritoryMember[],
        ids: readonly number[],
    ): Promise<void> {
        if (saved[0]?.kind === 'product') {
            await this.slices.refresh(txCtx, saved[0].territoryId, ids);
        }
    }

    private async insertLocked(
        txCtx: RequestContext,
        territoryId: number,
        ids: readonly number[],
        validFrom: string,
    ): Promise<TerritoryMember[]> {
        const territory = await this.reloadActive(txCtx, territoryId);
        const qb = await this.counterparties.visibleFilteredQb(txCtx, {});
        const visible = await getManyBounded(
            qb.andWhere('c.id IN (:...memberIds)', { memberIds: ids }),
            MEMBER_BATCH_LIMIT,
        );
        if (visible.length !== ids.length) throw new UserInputError('Unknown counterparty');
        const inactive = visible.filter(c => !c.isActive);
        if (inactive.length > 0) {
            throw new UserInputError(
                `Inactive counterparties cannot be added: ${inactive.map(c => c.id).join(', ')}`,
            );
        }
        const isProduct = territory.type === 'product';
        // A primary member is unique per channel; a product member only per territory, the slices guard the products.
        const existing = await findBounded(
            this.connection.getRepository(txCtx, TerritoryMember),
            {
                where: isProduct
                    ? { counterpartyId: In(ids), territoryId }
                    : { counterpartyId: In(ids), channelId: territory.channelId, kind: 'primary' },
            },
            MEMBER_BATCH_LIMIT * 20,
        );
        const taken = ids.filter(id =>
            findOverlap(
                existing.filter(m => m.counterpartyId === id),
                { validFrom, validTo: null },
            ),
        );
        if (taken.length > 0) {
            throw new UserInputError(
                isProduct
                    ? `Counterparties already in this territory: ${taken.join(', ')}`
                    : `Counterparties already in a territory of this channel: ${taken.join(', ')}`,
            );
        }
        const saved = await this.connection.getRepository(txCtx, TerritoryMember).save(
            ids.map(
                counterpartyId =>
                    new TerritoryMember({
                        territoryId,
                        counterpartyId,
                        channelId: territory.channelId,
                        kind: territory.type,
                        validFrom,
                        validTo: null,
                    }),
            ),
        );
        return saved;
    }

    async close(
        ctx: RequestContext,
        territoryId: number,
        counterpartyIds: readonly number[],
    ): Promise<TerritoryMember[]> {
        const ids = uniqueIds(counterpartyIds);
        const { channelId } = await this.scopes.loadWritable(ctx, territoryId);
        return withAggregateLock(this.connection, ctx, channelLockKey(channelId), async txCtx => {
            const territory = await this.connection
                .getRepository(txCtx, Territory)
                .findOneByOrFail({ id: territoryId });
            const isProduct = territory.type === 'product';
            const day = isProduct
                ? await this.dates.productBoundary(txCtx, territory, ids)
                : this.dates.today();
            const closed = await closeMembers(this.connection, txCtx, territory, ids, day);
            if (isProduct) await this.slices.refresh(txCtx, territoryId, ids);
            return closed;
        });
    }

    private async reloadActive(ctx: RequestContext, territoryId: number): Promise<Territory> {
        const territory = await this.connection
            .getRepository(ctx, Territory)
            .findOneByOrFail({ id: territoryId });
        if (territory.status !== 'active') throw new TerritoryRefusalError('territoryInactive');
        return territory;
    }
}
