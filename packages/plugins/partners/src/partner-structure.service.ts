import { Injectable } from '@nestjs/common';
import { EntityNotFoundError, RequestContext, TransactionalConnection } from '@vendure/core';
import { CounterpartyService } from '@mivend/plugin-counterparty';
import { NumberingService } from '@mivend/plugin-numbering';
import { lockAggregates } from 'shared';
import { In, IsNull } from 'typeorm';

import { PartnerCommitmentTransferService } from './commitment/partner-commitment-transfer.service';

import { Partner } from './entities/partner.entity';
import { PartnerCounterparty } from './entities/partner-counterparty.entity';
import { PartnerRefusalError } from './partner-errors';
import { PartnerMembershipPort } from './partner-membership.port';
import { linkLockKey, PartnerLinkService, unlinkLockKey } from './partner-link.service';
import {
    assertMergeAllowed,
    assertMoveAllowed,
    cleanName,
    cleanReason,
    planSplit,
    STRUCTURE_BATCH_MAX,
    uniqueChosen,
} from './partner-rules';
import { PartnerOwnerService } from './owner/partner-owner.service';
import { PartnerScopeService } from './partner-scope.service';
import { PartnerSiteMoveService } from './partner-site-move.service';
import { PartnerStructureLogService } from './partner-structure-log.service';

const withMoved = (text: string, label: string, ids: ReadonlyArray<string | number>): string =>
    ids.length
        ? `${text} [${ids.length} ${label}: ${ids.slice(0, 50).join(',')}${ids.length > 50 ? ',...' : ''}]`
        : text;

// Structure operations change links from today; each writes one audit row in the same transaction.
@Injectable()
export class PartnerStructureService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly numbering: NumberingService,
        private readonly scopes: PartnerScopeService,
        private readonly owners: PartnerOwnerService,
        private readonly links: PartnerLinkService,
        private readonly counterparties: CounterpartyService,
        private readonly log: PartnerStructureLogService,
        private readonly siteMoves: PartnerSiteMoveService,
        private readonly membership: PartnerMembershipPort,
        private readonly commitments: PartnerCommitmentTransferService,
    ) {}

    async moveCounterparty(
        ctx: RequestContext,
        counterpartyId: number,
        toPartnerId: number,
        reason: string,
    ): Promise<void> {
        const why = cleanReason(reason);
        await this.assertWritableCounterparties(ctx, [counterpartyId]);
        const hint = await this.openLinkOf(ctx, counterpartyId);
        if (!hint) throw new PartnerRefusalError('counterpartyNotLinked');
        const sourceId = hint.partnerId;
        await this.locked(ctx, [sourceId, toPartnerId], [counterpartyId], async tx => {
            const open = await this.openLinkOf(tx, counterpartyId);
            if (!open || open.partnerId !== sourceId) {
                throw new PartnerRefusalError('structureChanged');
            }
            const [source, target] = await this.loadWritable(tx, sourceId, toPartnerId);
            assertMoveAllowed({
                sourceId,
                targetId: toPartnerId,
                sourceOpenCount: await this.openCount(tx, sourceId),
                retired:
                    source.retiredIntoPartnerId !== null || target.retiredIntoPartnerId !== null,
            });
            await this.shift(tx, [open], toPartnerId);
            const carried = await this.commitments.carry(tx, sourceId, toPartnerId, [
                counterpartyId,
            ]);
            await this.log.record(tx, {
                operation: 'move',
                reason: withMoved(why, 'commitments carried', carried),
                partnerIds: [sourceId, toPartnerId],
                counterpartyIds: [counterpartyId],
            });
        });
    }

    async splitPartner(
        ctx: RequestContext,
        partnerId: number,
        counterpartyIds: number[],
        newName: string,
        reason: string,
    ): Promise<Partner> {
        const why = cleanReason(reason);
        const name = cleanName(newName);
        const chosen = uniqueChosen(counterpartyIds);
        await this.assertWritableCounterparties(ctx, chosen);
        return this.locked(ctx, [partnerId], [], async tx => {
            const [source] = await this.loadWritable(tx, partnerId);
            if (source.retiredIntoPartnerId !== null)
                throw new PartnerRefusalError('partnerRetired');
            const rows = await this.connection.getRepository(tx, PartnerCounterparty).find({
                where: { partnerId, validTo: IsNull(), counterpartyId: In(chosen) },
                take: STRUCTURE_BATCH_MAX,
            });
            planSplit(chosen, rows.length, await this.openCount(tx, partnerId));
            const created = await this.connection.getRepository(tx, Partner).save(
                new Partner({
                    name,
                    status: 'active',
                    number: await this.numbering.next(tx, 'partner'),
                }),
            );
            await this.owners.copyOpen(tx, partnerId, Number(created.id));
            await this.shift(tx, rows, Number(created.id));
            await this.membership.split(tx, partnerId, Number(created.id));
            const carried = await this.commitments.carry(tx, partnerId, Number(created.id), chosen);
            await this.log.record(tx, {
                operation: 'split',
                reason: withMoved(why, 'commitments carried', carried),
                partnerIds: [partnerId, Number(created.id)],
                counterpartyIds: chosen,
            });
            return created;
        });
    }

    async mergePartners(
        ctx: RequestContext,
        sourceId: number,
        targetId: number,
        reason: string,
    ): Promise<void> {
        const why = cleanReason(reason);
        await this.locked(ctx, [sourceId, targetId], [], async tx => {
            const [source, target] = await this.loadWritable(tx, sourceId, targetId);
            assertMergeAllowed({
                sourceId,
                targetId,
                retiredIds: [source, target]
                    .filter(p => p.retiredIntoPartnerId !== null)
                    .map(p => Number(p.id)),
            });
            const rows = await this.connection.getRepository(tx, PartnerCounterparty).find({
                where: { partnerId: sourceId, validTo: IsNull() },
                take: STRUCTURE_BATCH_MAX + 1,
            });
            if (rows.length > STRUCTURE_BATCH_MAX) throw new PartnerRefusalError('tooLarge');
            const ids = rows.map(row => row.counterpartyId);
            await this.assertWritableCounterparties(tx, ids);
            await this.shift(tx, rows, targetId);
            await this.connection
                .getRepository(tx, Partner)
                .save(
                    Object.assign(source, { retiredIntoPartnerId: targetId, status: 'inactive' }),
                );
            const sites = await this.siteMoves.moveAll(tx, sourceId, targetId);
            await this.membership.merge(tx, sourceId, targetId);
            const commitments = await this.commitments.moveAll(tx, sourceId, targetId);
            await this.log.record(tx, {
                operation: 'merge',
                reason: withMoved(
                    withMoved(why, 'sites moved', sites),
                    'commitments moved',
                    commitments,
                ),
                partnerIds: [sourceId, targetId],
                counterpartyIds: ids,
            });
        });
    }

    async resolveReview(ctx: RequestContext, partnerId: number, reason: string): Promise<void> {
        const why = cleanReason(reason);
        await this.connection.withTransaction(ctx, async tx => {
            const repo = this.connection.getRepository(tx, Partner);
            const partner = await repo
                .createQueryBuilder('p')
                .setLock('pessimistic_write')
                .where('p.id = :partnerId', { partnerId })
                .getOne();
            if (!partner) throw new EntityNotFoundError('Partner', partnerId);
            await this.scopes.assertCanWrite(tx, partner);
            if (partner.retiredIntoPartnerId !== null)
                throw new PartnerRefusalError('partnerRetired');
            if (partner.reviewReason === null) throw new PartnerRefusalError('notInReview');
            await repo.save(
                Object.assign(partner, {
                    reviewReason: null,
                    reviewedAt: new Date(),
                    reviewedById: await this.scopes.currentAdministratorId(tx),
                }),
            );
            await this.log.record(tx, {
                operation: 'review-resolve',
                reason: why,
                partnerIds: [partnerId],
                counterpartyIds: [],
            });
        });
    }

    // Partner locks in one hash-ordered statement (as every member writer does), then link locks, then commitments.
    private locked<T>(
        ctx: RequestContext,
        partnerIds: number[],
        counterpartyIds: number[],
        work: (ctx: RequestContext) => Promise<T>,
    ): Promise<T> {
        return this.connection.withTransaction(ctx, async tx => {
            await lockAggregates(this.connection, tx, [...new Set(partnerIds)].map(unlinkLockKey));
            await lockAggregates(this.connection, tx, counterpartyIds.map(linkLockKey));
            await this.commitments.lock(tx, [...new Set(partnerIds)]);
            return work(tx);
        });
    }

    // Closes the given open links and opens the same counterparties on the target, all from today.
    private async shift(
        ctx: RequestContext,
        rows: PartnerCounterparty[],
        targetId: number,
    ): Promise<void> {
        const administratorId = await this.scopes.currentAdministratorId(ctx);
        for (const row of rows) {
            await this.links.closeOpen(ctx, row);
            await this.links.insertOpen(ctx, targetId, row.counterpartyId, administratorId);
        }
    }

    private openLinkOf(
        ctx: RequestContext,
        counterpartyId: number,
    ): Promise<PartnerCounterparty | null> {
        return this.connection
            .getRepository(ctx, PartnerCounterparty)
            .findOne({ where: { counterpartyId, validTo: IsNull() } });
    }

    private openCount(ctx: RequestContext, partnerId: number): Promise<number> {
        return this.connection
            .getRepository(ctx, PartnerCounterparty)
            .count({ where: { partnerId, validTo: IsNull() } });
    }

    private async loadWritable(ctx: RequestContext, ...ids: number[]): Promise<Partner[]> {
        const rows = await this.connection.getRepository(ctx, Partner).find({
            where: { id: In(ids) },
            order: { id: 'ASC' },
            lock: { mode: 'pessimistic_write' },
        });
        return Promise.all(
            ids.map(async id => {
                const row = rows.find(r => Number(r.id) === id);
                if (!row) throw new EntityNotFoundError('Partner', id);
                await this.scopes.assertCanWrite(ctx, row);
                return row;
            }),
        );
    }

    private async assertWritableCounterparties(ctx: RequestContext, ids: number[]): Promise<void> {
        for (const id of ids) {
            const counterparty = await this.counterparties.findOneVisible(ctx, id);
            if (!counterparty) throw new EntityNotFoundError('Counterparty', id);
            await this.scopes.assertCounterpartyWritable(ctx, counterparty);
        }
    }
}
