import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection, UserInputError } from '@vendure/core';
import { Counterparty, CounterpartyService } from '@mivend/plugin-counterparty';
import { findBounded, getManyBounded, withAggregateLock } from 'shared';
import { In } from 'typeorm';

import { assertCloseDate, assertIsoDay, findOverlap, todayIso } from './date-rules';
import { Territory } from './entities/territory.entity';
import { TerritoryMember } from './entities/territory-member.entity';
import { ProductSliceService } from './product/product-slice.service';
import { TerritoryRefusalError } from './territory-errors';
import { TerritoryScopeService } from './territory-scope.service';

export const MEMBER_BATCH_LIMIT = 500;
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
    ) {}

    async add(
        ctx: RequestContext,
        territoryId: number,
        counterpartyIds: readonly number[],
        validFromInput?: string | null,
    ): Promise<TerritoryMember[]> {
        const ids = uniqueIds(counterpartyIds);
        const validFrom = assertIsoDay(validFromInput ?? todayIso(), 'validFrom');
        const { channelId } = await this.scopes.loadWritable(ctx, territoryId);
        return withAggregateLock(this.connection, ctx, channelLockKey(channelId), txCtx =>
            this.addLocked(txCtx, territoryId, ids, validFrom),
        );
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
        validToInput?: string | null,
    ): Promise<TerritoryMember[]> {
        const ids = uniqueIds(counterpartyIds);
        const validTo = assertIsoDay(validToInput ?? todayIso(), 'validTo');
        const { channelId } = await this.scopes.loadWritable(ctx, territoryId);
        return withAggregateLock(this.connection, ctx, channelLockKey(channelId), async txCtx => {
            const isProduct =
                (
                    await this.connection
                        .getRepository(txCtx, Territory)
                        .findOneByOrFail({ id: territoryId })
                ).type === 'product';
            const repo = this.connection.getRepository(txCtx, TerritoryMember);
            const open = await findBounded(
                repo,
                { where: { territoryId, counterpartyId: In(ids) } },
                MEMBER_BATCH_LIMIT * 20,
            );
            const current = ids.map(id =>
                open.find(m => m.counterpartyId === id && m.validTo === null),
            );
            const missing = ids.filter((_, index) => !current[index]);
            if (missing.length > 0) {
                throw new UserInputError(
                    `Not current members of this territory: ${missing.join(', ')}`,
                );
            }
            const records = current as TerritoryMember[];
            const active = isProduct
                ? []
                : await findBounded(
                      this.connection.getRepository(txCtx, Counterparty),
                      { where: { id: In(ids), isActive: true }, select: { id: true } },
                      MEMBER_BATCH_LIMIT,
                  );
            if (active.length > 0) {
                throw new UserInputError(
                    `An active counterparty can only be moved, not closed: ${active.map(c => c.id).join(', ')}`,
                );
            }
            for (const record of records) assertCloseDate(record, validTo);
            for (const record of records) record.validTo = validTo;
            const saved = await repo.save(records);
            if (isProduct) await this.slices.refresh(txCtx, territoryId, ids);
            return saved;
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
