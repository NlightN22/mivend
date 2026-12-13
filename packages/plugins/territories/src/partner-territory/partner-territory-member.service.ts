import { Injectable } from '@nestjs/common';
import {
    EntityNotFoundError,
    RequestContext,
    TransactionalConnection,
    UserInputError,
} from '@vendure/core';
import { Partner } from '@mivend/plugin-partners';
import { findBounded, withAggregateLock } from 'shared';
import { In } from 'typeorm';

import { EffectiveDateService } from '../effective-date.service';
import { PartnerTerritoryMember } from '../entities/partner-territory-member.entity';
import { Territory } from '../entities/territory.entity';
import { MEMBER_BATCH_LIMIT } from '../member-limits';
import { TerritoryRefusalError } from '../territory-errors';
import { TerritoryScopeService } from '../territory-scope.service';
import { channelLockKey } from '../territory-member.service';
import { overlapsExisting, type DerivedMember } from './partner-territory-rules';

// Same lock as the counterparty members: one channel lock per write, taken before any read of the members.
@Injectable()
export class PartnerTerritoryMemberService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly scopes: TerritoryScopeService,
        private readonly dates: EffectiveDateService,
    ) {}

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
        return withAggregateLock(this.connection, ctx, channelLockKey(channelId), async txCtx => {
            const territory = await this.connection
                .getRepository(txCtx, Territory)
                .findOneByOrFail({ id: territoryId });
            if (territory.status !== 'active') throw new TerritoryRefusalError('territoryInactive');
            await this.assertLivePartners(txCtx, ids);
            const day = this.dates.today();
            const rows = ids.map(partnerId => ({
                partnerId,
                territoryId,
                channelId: territory.channelId,
                kind: territory.type,
                validFrom: day,
            }));
            const taken = await this.takenRows(txCtx, rows, day);
            if (taken.length > 0) {
                throw new UserInputError(
                    `Partners already in a territory of this scope: ${taken.map(row => row.partnerId).join(', ')}`,
                );
            }
            return this.saveRows(txCtx, rows);
        });
    }

    // The caller holds the channel locks of every row; rows that overlap an existing member are dropped and counted.
    async insertLocked(
        txCtx: RequestContext,
        rows: readonly DerivedMember[],
        day: string,
    ): Promise<{ saved: PartnerTerritoryMember[]; skipped: number }> {
        const taken = new Set(await this.takenRows(txCtx, rows, day));
        const fresh = rows.filter(row => !taken.has(row));
        return { saved: await this.saveRows(txCtx, fresh), skipped: rows.length - fresh.length };
    }

    async close(
        ctx: RequestContext,
        territoryId: number,
        partnerIds: readonly number[],
    ): Promise<PartnerTerritoryMember[]> {
        const ids = [...new Set(partnerIds)];
        const { channelId } = await this.scopes.loadWritable(ctx, territoryId);
        return withAggregateLock(this.connection, ctx, channelLockKey(channelId), async txCtx => {
            const day = this.dates.today();
            const repo = this.connection.getRepository(txCtx, PartnerTerritoryMember);
            const open = await findBounded(
                repo,
                { where: { territoryId, partnerId: In(ids) } },
                MEMBER_BATCH_LIMIT * 20,
            );
            const live = open.filter(m => m.validTo === null || m.validTo > day);
            const missing = ids.filter(id => !live.some(m => m.partnerId === id));
            if (missing.length > 0) {
                throw new UserInputError(
                    `Not current members of this territory: ${missing.join(', ')}`,
                );
            }
            const withdrawn = live.filter(m => m.validFrom >= day);
            if (withdrawn.length > 0) await repo.remove(withdrawn);
            const closing = live.filter(m => m.validFrom < day);
            for (const m of closing) m.validTo = day;
            return repo.save(closing);
        });
    }

    private async takenRows(
        txCtx: RequestContext,
        rows: readonly DerivedMember[],
        day: string,
    ): Promise<DerivedMember[]> {
        const partnerIds = [...new Set(rows.map(row => row.partnerId))];
        const existing = await findBounded(
            this.connection.getRepository(txCtx, PartnerTerritoryMember),
            { where: { partnerId: In(partnerIds) } },
            MEMBER_BATCH_LIMIT * 20,
        );
        return rows.filter(row => overlapsExisting(row, existing, day));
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

    private async assertLivePartners(txCtx: RequestContext, ids: readonly number[]): Promise<void> {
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
        const dead = found.filter(p => p.status !== 'active' || p.retiredIntoPartnerId !== null);
        if (dead.length > 0) {
            throw new UserInputError(
                `Inactive or retired partners cannot be added: ${dead.map(p => p.id).join(', ')}`,
            );
        }
    }
}
