import { Injectable } from '@nestjs/common';
import {
    EntityNotFoundError,
    RequestContext,
    TransactionalConnection,
    UserInputError,
} from '@vendure/core';
import { Partner, PartnerScopeService } from '@mivend/plugin-partners';
import { findBounded } from 'shared';
import { In } from 'typeorm';

import { EffectiveDateService } from '../effective-date.service';
import { ProductSliceService } from '../product/product-slice.service';
import { PartnerTerritoryMember } from '../entities/partner-territory-member.entity';
import { Territory } from '../entities/territory.entity';
import { MEMBER_BATCH_LIMIT } from '../member-limits';
import { TerritoryRefusalError } from '../territory-errors';
import { TerritoryScopeService } from '../territory-scope.service';
import { closeMembers } from './partner-member-close';
import { withPartnerAndChannelLocks } from './partner-write-lock';
import { blockingMember, type DerivedMember, type ExistingMember } from './partner-territory-rules';

// The only writer of territory membership: the partner locks, then one channel lock per write, taken before any read of the members.
@Injectable()
export class PartnerTerritoryMemberService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly scopes: TerritoryScopeService,
        private readonly partnerScopes: PartnerScopeService,
        private readonly slices: ProductSliceService,
        private readonly dates: EffectiveDateService,
    ) {}

    today(): string {
        return this.dates.today();
    }

    async add(
        ctx: RequestContext,
        territoryId: number,
        partnerIds: readonly number[],
    ): Promise<PartnerTerritoryMember[]> {
        const ids = [...new Set(partnerIds)];
        if (ids.length === 0 || ids.length > MEMBER_BATCH_LIMIT || ids.some(id => !(id > 0))) {
            throw new UserInputError(`Choose 1 to ${MEMBER_BATCH_LIMIT} partners`);
        }
        const { channelId } = await this.scopes.loadWritable(ctx, territoryId);
        return withPartnerAndChannelLocks(this.connection, ctx, ids, channelId, async txCtx => {
            const territory = await this.connection
                .getRepository(txCtx, Territory)
                .findOneByOrFail({ id: territoryId });
            if (territory.status !== 'active') throw new TerritoryRefusalError('territoryInactive');
            await this.partnerScopes.assertCanWriteAll(
                txCtx,
                await this.assertLivePartners(txCtx, ids),
            );
            return this.insertStrict(txCtx, territory, ids, this.dates.today());
        });
    }

    // The caller holds the channel lock inside a transaction and has checked who may be written.
    async addAllLocked(
        txCtx: RequestContext,
        territory: Territory,
        ids: readonly number[],
        validFrom: string,
    ): Promise<number> {
        let count = 0;
        for (let start = 0; start < ids.length; start += MEMBER_BATCH_LIMIT) {
            const batch = ids.slice(start, start + MEMBER_BATCH_LIMIT);
            await this.assertLivePartners(txCtx, batch);
            count += (await this.insertStrict(txCtx, territory, batch, validFrom, false)).length;
        }
        await this.refreshSlices(txCtx, territory, ids);
        return count;
    }

    refreshSlices(
        txCtx: RequestContext,
        territory: Territory,
        partnerIds: readonly number[] | null,
    ): Promise<void> {
        return territory.type === 'product'
            ? this.slices.refresh(txCtx, Number(territory.id), partnerIds)
            : Promise.resolve();
    }

    private async insertStrict(
        txCtx: RequestContext,
        territory: Territory,
        ids: readonly number[],
        day: string,
        refresh = true,
    ): Promise<PartnerTerritoryMember[]> {
        const rows = ids.map(partnerId => ({
            partnerId,
            territoryId: Number(territory.id),
            channelId: territory.channelId,
            kind: territory.type,
            validFrom: day,
        }));
        const blocked = await this.blockedRows(txCtx, rows, day);
        const primary = blocked.filter(({ holder }) => holder.kind === 'primary');
        if (primary.length > 0) await this.refusePrimary(txCtx, primary);
        if (blocked.length > 0) {
            throw new UserInputError(
                `Partners already in this territory: ${blocked.map(b => b.row.partnerId).join(', ')}`,
            );
        }
        const saved = await this.saveRows(txCtx, rows);
        if (refresh) await this.refreshSlices(txCtx, territory, ids);
        return saved;
    }

    // The caller holds the channel locks of every row; rows that overlap an existing member of the same territory are dropped and counted; another primary territory is refused.
    async insertLocked(
        txCtx: RequestContext,
        rows: readonly DerivedMember[],
        day: string,
    ): Promise<{ saved: PartnerTerritoryMember[]; skipped: number }> {
        const blocked = await this.blockedRows(txCtx, rows, day);
        const elsewhere = blocked.filter(
            ({ row, holder }) =>
                holder.kind === 'primary' && holder.territoryId !== row.territoryId,
        );
        if (elsewhere.length > 0) await this.refusePrimary(txCtx, elsewhere);
        const taken = new Set(blocked.map(b => b.row));
        const fresh = rows.filter(row => !taken.has(row));
        return { saved: await this.saveRows(txCtx, fresh), skipped: rows.length - fresh.length };
    }

    async close(
        ctx: RequestContext,
        territoryId: number,
        partnerIds: readonly number[],
    ): Promise<PartnerTerritoryMember[]> {
        const ids = [...new Set(partnerIds)];
        if (ids.length === 0 || ids.length > MEMBER_BATCH_LIMIT || ids.some(id => !(id > 0))) {
            throw new UserInputError(`Choose 1 to ${MEMBER_BATCH_LIMIT} partners`);
        }
        const { channelId } = await this.scopes.loadWritable(ctx, territoryId);
        return withPartnerAndChannelLocks(this.connection, ctx, ids, channelId, async txCtx => {
            const territory = await this.connection
                .getRepository(txCtx, Territory)
                .findOneByOrFail({ id: territoryId });
            await this.partnerScopes.assertCanWriteAll(txCtx, await this.partnersOf(txCtx, ids));
            const closed = await closeMembers(
                this.connection,
                txCtx,
                territory,
                ids,
                this.dates.today(),
            );
            await this.refreshSlices(txCtx, territory, ids);
            return closed;
        });
    }

    private async blockedRows(
        txCtx: RequestContext,
        rows: readonly DerivedMember[],
        day: string,
    ): Promise<Array<{ row: DerivedMember; holder: ExistingMember }>> {
        const partnerIds = [...new Set(rows.map(row => row.partnerId))];
        const existing = await findBounded(
            this.connection.getRepository(txCtx, PartnerTerritoryMember),
            { where: { partnerId: In(partnerIds) } },
            MEMBER_BATCH_LIMIT * 20,
        );
        return rows.flatMap(row => {
            const holder = blockingMember(row, existing, day);
            return holder ? [{ row, holder }] : [];
        });
    }

    private async refusePrimary(
        txCtx: RequestContext,
        blocked: ReadonlyArray<{ row: DerivedMember; holder: ExistingMember }>,
    ): Promise<never> {
        const territories = await findBounded(
            this.connection.getRepository(txCtx, Territory),
            { where: { id: In([...new Set(blocked.map(b => b.holder.territoryId))]) } },
            MEMBER_BATCH_LIMIT,
        );
        const name = (id: number): string =>
            territories.find(t => Number(t.id) === id)?.name ?? String(id);
        const first = blocked[0];
        throw new TerritoryRefusalError(
            'partnerHasPrimary',
            `Partners already have a primary territory: ${blocked
                .map(b => `${b.row.partnerId} in "${name(b.holder.territoryId)}"`)
                .join(', ')}`,
            {
                partnerIds: blocked.map(b => b.row.partnerId),
                territoryId: first.holder.territoryId,
                territoryName: name(first.holder.territoryId),
            },
        );
    }

    private saveRows(
        txCtx: RequestContext,
        rows: readonly DerivedMember[],
    ): Promise<PartnerTerritoryMember[]> {
        return this.connection.getRepository(txCtx, PartnerTerritoryMember).save(
            rows.map(row => new PartnerTerritoryMember({ ...row, validTo: null })),
            {
                chunk: MEMBER_BATCH_LIMIT,
            },
        );
    }

    private async partnersOf(txCtx: RequestContext, ids: readonly number[]): Promise<Partner[]> {
        const found = await findBounded(
            this.connection.getRepository(txCtx, Partner),
            {
                where: { id: In([...ids]) },
                select: { id: true, status: true, retiredIntoPartnerId: true },
            },
            MEMBER_BATCH_LIMIT,
        );
        if (found.length !== ids.length) {
            throw new EntityNotFoundError(
                'Partner',
                ids.find(id => !found.some(p => Number(p.id) === id)) ?? 0,
            );
        }
        return found;
    }

    private async assertLivePartners(
        txCtx: RequestContext,
        ids: readonly number[],
    ): Promise<Partner[]> {
        const found = await this.partnersOf(txCtx, ids);
        const dead = found.filter(p => p.status !== 'active' || p.retiredIntoPartnerId !== null);
        if (dead.length > 0) {
            throw new UserInputError(
                `Inactive or retired partners cannot be added: ${dead.map(p => p.id).join(', ')}`,
            );
        }
        return found;
    }
}
