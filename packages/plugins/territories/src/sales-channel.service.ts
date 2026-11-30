import { Injectable } from '@nestjs/common';
import {
    EntityNotFoundError,
    RequestContext,
    TransactionalConnection,
    UserInputError,
} from '@vendure/core';
import { clampSkip, clampTake, ctxQueryBounded, getPageAndCount, withAggregateLock } from 'shared';

import { SalesChannel } from './entities/sales-channel.entity';
import { assertChannelName, likeTerm } from './sales-channel-rules';
import type { SalesChannelDto, SalesChannelListOptions } from './types';

export const CHANNEL_NAMES_LOCK = 'sales-channel-names';

// The directory of sales channels in system settings; a channel is never deleted, only deactivated.
@Injectable()
export class SalesChannelService {
    constructor(private readonly connection: TransactionalConnection) {}

    async list(
        ctx: RequestContext,
        options: SalesChannelListOptions | null | undefined,
    ): Promise<{ items: SalesChannelDto[]; totalItems: number }> {
        const qb = this.connection.getRepository(ctx, SalesChannel).createQueryBuilder('c');
        const term = options?.search?.trim();
        if (term) qb.andWhere(`c.name ILIKE :term ESCAPE '\\'`, { term: likeTerm(term) });
        if (options?.activeOnly) qb.andWhere('c.active = true');
        qb.orderBy('c.name', 'ASC').addOrderBy('c.id', 'ASC');
        const page = await getPageAndCount(
            qb,
            clampTake(options?.take ?? undefined),
            clampSkip(options?.skip ?? undefined),
        );
        const counts = await this.territoryCounts(
            ctx,
            page.items.map(item => Number(item.id)),
        );
        return {
            items: page.items.map(item => this.toDto(item, counts.get(Number(item.id)) ?? 0)),
            totalItems: page.totalItems,
        };
    }

    create(ctx: RequestContext, nameInput: string): Promise<SalesChannelDto> {
        const name = assertChannelName(nameInput);
        return withAggregateLock(this.connection, ctx, CHANNEL_NAMES_LOCK, async txCtx => {
            await this.assertNameFree(txCtx, name, null);
            const saved = await this.connection
                .getRepository(txCtx, SalesChannel)
                .save(new SalesChannel({ name, active: true }));
            return this.toDto(saved, 0);
        });
    }

    rename(ctx: RequestContext, id: number, nameInput: string): Promise<SalesChannelDto> {
        const name = assertChannelName(nameInput);
        return withAggregateLock(this.connection, ctx, CHANNEL_NAMES_LOCK, async txCtx => {
            const channel = await this.load(txCtx, id);
            await this.assertNameFree(txCtx, name, id);
            channel.name = name;
            const saved = await this.connection.getRepository(txCtx, SalesChannel).save(channel);
            return this.toDto(saved, (await this.territoryCounts(txCtx, [id])).get(id) ?? 0);
        });
    }

    // The row lock orders this against createTerritory, which locks the channel row it picks.
    setActive(ctx: RequestContext, id: number, active: boolean): Promise<SalesChannelDto> {
        return this.connection.withTransaction(ctx, async txCtx => {
            const channel = await this.load(txCtx, id, 'pessimistic_write');
            channel.active = active;
            const saved = await this.connection.getRepository(txCtx, SalesChannel).save(channel);
            return this.toDto(saved, (await this.territoryCounts(txCtx, [id])).get(id) ?? 0);
        });
    }

    private async load(
        ctx: RequestContext,
        id: number,
        mode?: 'pessimistic_write',
    ): Promise<SalesChannel> {
        const channel = await this.connection.getRepository(ctx, SalesChannel).findOne({
            where: { id },
            ...(mode ? { lock: { mode } } : {}),
        });
        if (!channel) throw new EntityNotFoundError('SalesChannel', String(id));
        return channel;
    }

    private async assertNameFree(
        ctx: RequestContext,
        name: string,
        exceptId: number | null,
    ): Promise<void> {
        const qb = this.connection
            .getRepository(ctx, SalesChannel)
            .createQueryBuilder('c')
            .where('lower(c.name) = lower(:name)', { name });
        if (exceptId !== null) qb.andWhere('c.id <> :exceptId', { exceptId });
        if ((await qb.getCount()) > 0) {
            throw new UserInputError('A sales channel with this name already exists');
        }
    }

    private async territoryCounts(
        ctx: RequestContext,
        ids: number[],
    ): Promise<Map<number, number>> {
        if (ids.length === 0) return new Map();
        const rows = await ctxQueryBounded<{ channelId: number; count: string }>(
            this.connection,
            ctx,
            `SELECT "channelId", COUNT(*) AS "count" FROM "territory"
             WHERE "channelId" = ANY($1) GROUP BY "channelId"`,
            [ids],
            ids.length,
        );
        return new Map(rows.map(row => [row.channelId, Number(row.count)]));
    }

    private toDto(channel: SalesChannel, territoryCount: number): SalesChannelDto {
        return {
            id: String(channel.id),
            uuid: channel.uuid,
            name: channel.name,
            active: channel.active,
            territoryCount,
        };
    }
}
