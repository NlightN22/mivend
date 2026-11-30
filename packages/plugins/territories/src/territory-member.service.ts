import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection, UserInputError } from '@vendure/core';
import { Counterparty, CounterpartyService } from '@mivend/plugin-counterparty';
import { findBounded, getManyBounded, withAggregateLock } from 'shared';
import { In } from 'typeorm';

import { assertCloseDate, assertIsoDay, findOverlap, todayIso } from './date-rules';
import { Territory } from './entities/territory.entity';
import { TerritoryMember } from './entities/territory-member.entity';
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
    ) {}

    async add(
        ctx: RequestContext,
        territoryId: number,
        counterpartyIds: readonly number[],
        validFromInput?: string | null,
    ): Promise<TerritoryMember[]> {
        const ids = uniqueIds(counterpartyIds);
        const validFrom = assertIsoDay(validFromInput ?? todayIso(), 'validFrom');
        const channelId = await this.writableChannel(ctx, territoryId);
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
        const existing = await findBounded(
            this.connection.getRepository(txCtx, TerritoryMember),
            { where: { counterpartyId: In(ids), channelId: territory.channelId } },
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
                `Counterparties already in a territory of this channel: ${taken.join(', ')}`,
            );
        }
        return this.connection.getRepository(txCtx, TerritoryMember).save(
            ids.map(
                counterpartyId =>
                    new TerritoryMember({
                        territoryId,
                        counterpartyId,
                        channelId: territory.channelId,
                        validFrom,
                        validTo: null,
                    }),
            ),
        );
    }

    async close(
        ctx: RequestContext,
        territoryId: number,
        counterpartyIds: readonly number[],
        validToInput?: string | null,
    ): Promise<TerritoryMember[]> {
        const ids = uniqueIds(counterpartyIds);
        const validTo = assertIsoDay(validToInput ?? todayIso(), 'validTo');
        const channelId = await this.writableChannel(ctx, territoryId);
        return withAggregateLock(this.connection, ctx, channelLockKey(channelId), async txCtx => {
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
            const active = await findBounded(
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
            return repo.save(records);
        });
    }

    private async writableChannel(ctx: RequestContext, territoryId: number): Promise<number> {
        const territory = await this.scopes.loadWritable(ctx, territoryId);
        return territory.channelId;
    }

    private async reloadActive(ctx: RequestContext, territoryId: number): Promise<Territory> {
        const territory = await this.connection
            .getRepository(ctx, Territory)
            .findOneByOrFail({ id: territoryId });
        if (territory.status !== 'active') throw new UserInputError('The territory is not active');
        return territory;
    }
}
