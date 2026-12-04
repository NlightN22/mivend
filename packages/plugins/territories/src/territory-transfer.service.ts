import { Injectable } from '@nestjs/common';
import {
    EntityNotFoundError,
    RequestContext,
    TransactionalConnection,
    UserInputError,
} from '@vendure/core';
import { CounterpartyService } from '@mivend/plugin-counterparty';
import { NumberingService } from '@mivend/plugin-numbering';
import { findBounded, getManyBounded } from 'shared';
import { In } from 'typeorm';

import { AdministratorDirectory } from './administrator-directory';
import { EffectiveDateService } from './effective-date.service';
import { entityId } from './entity-id';
import { Territory } from './entities/territory.entity';
import { TerritoryMember } from './entities/territory-member.entity';
import { TerritoryTransferRequest } from './entities/territory-transfer-request.entity';
import { TerritoryScopeService } from './territory-scope.service';
import { TerritoryTransferApplyService } from './territory-transfer-apply.service';
import { MEMBER_BATCH_LIMIT } from './territory-member.service';
import { TransferRequestPort } from './transfer-request.port';
import { planMove } from './transfer-rules';
import type { CreateTransferInput, TransferPreviewDto } from './transfer-types';

const MAX_REASON = 4000;

interface Pair {
    from: Territory;
    to: Territory;
}

@Injectable()
export class TerritoryTransferService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly scopes: TerritoryScopeService,
        private readonly counterparties: CounterpartyService,
        private readonly numbering: NumberingService,
        private readonly directory: AdministratorDirectory,
        private readonly apply: TerritoryTransferApplyService,
        private readonly port: TransferRequestPort,
        private readonly dates: EffectiveDateService,
    ) {}

    async preview(ctx: RequestContext, fromId: number, toId: number): Promise<TransferPreviewDto> {
        const { from, to } = await this.pair(ctx, fromId, toId);
        const head = to.headAdministratorId;
        const names = await this.directory.names(ctx, [head]);
        return {
            effectiveDate: await this.dates.boundary(ctx, [Number(from.id), Number(to.id)]),
            receivingHeadAdministratorId: head,
            receivingHeadName: names.get(head) ?? null,
        };
    }

    async create(
        ctx: RequestContext,
        input: CreateTransferInput,
    ): Promise<TerritoryTransferRequest> {
        const reason = input.reason.trim();
        if (!reason || reason.length > MAX_REASON) {
            throw new UserInputError(`The reason is required, at most ${MAX_REASON} characters`);
        }
        const ids = [...new Set(input.counterpartyIds.map(entityId))];
        if (ids.length === 0 || ids.length > MEMBER_BATCH_LIMIT) {
            throw new UserInputError(`Choose from 1 to ${MEMBER_BATCH_LIMIT} counterparties`);
        }
        const { from, to } = await this.pair(
            ctx,
            entityId(input.fromTerritoryId),
            entityId(input.toTerritoryId),
        );
        const actor = (await this.scopes.resolve(ctx)).administratorId;
        if (!actor) throw new UserInputError('Your account is not an administrator');
        return this.connection.withTransaction(ctx, async txCtx => {
            const effectiveDate = await this.dates.boundary(txCtx, [
                Number(from.id),
                Number(to.id),
            ]);
            const snapshot = await this.snapshot(txCtx, from, ids, effectiveDate);
            return this.connection.getRepository(txCtx, TerritoryTransferRequest).save(
                new TerritoryTransferRequest({
                    number: await this.numbering.next(txCtx, 'territory-transfer'),
                    fromTerritoryId: Number(from.id),
                    toTerritoryId: Number(to.id),
                    channelId: from.channelId,
                    counterparties: snapshot,
                    reason,
                    effectiveDate,
                    status: 'draft',
                    version: 1,
                    initiatorAdministratorId: actor,
                }),
            );
        });
    }

    async submit(ctx: RequestContext, id: number): Promise<TerritoryTransferRequest> {
        await this.loadWritable(ctx, id);
        return this.apply.withTransferLock(ctx, id, async txCtx => {
            const row = await this.apply.lockRow(txCtx, id);
            if (row.status !== 'draft')
                throw new UserInputError(`The request is already ${row.status}`);
            const { to } = await this.pair(txCtx, row.fromTerritoryId, row.toTerritoryId);
            row.effectiveDate = await this.apply.moveDay(txCtx, row);
            await this.resolveParticipants(txCtx, row, to);
            row.status = 'submitted';
            const saved = await this.connection
                .getRepository(txCtx, TerritoryTransferRequest)
                .save(row);
            await this.port.enqueue(txCtx, Number(saved.id));
            return saved;
        });
    }

    async cancel(ctx: RequestContext, id: number): Promise<TerritoryTransferRequest> {
        await this.loadWritable(ctx, id);
        return this.apply.withTransferLock(ctx, id, async txCtx => {
            const row = await this.apply.lockRow(txCtx, id);
            if (row.status !== 'draft' && row.status !== 'submitted') {
                throw new UserInputError(`The request is already ${row.status}`);
            }
            if (row.status === 'submitted') await this.port.cancel(txCtx, id);
            row.status = 'cancelled';
            row.decidedAt = new Date();
            row.statusReason = 'Cancelled by the author';
            return this.connection.getRepository(txCtx, TerritoryTransferRequest).save(row);
        });
    }

    private async resolveParticipants(
        ctx: RequestContext,
        row: TerritoryTransferRequest,
        to: Territory,
    ): Promise<void> {
        const initiator = await this.directory.erpIdOf(ctx, row.initiatorAdministratorId);
        const head = await this.directory.erpIdOf(ctx, to.headAdministratorId);
        if (!initiator) throw new UserInputError('Your account has no ERP user id to submit with');
        if (!head)
            throw new UserInputError('The head of the receiving territory has no ERP user id');
        row.receivingHeadAdministratorId = to.headAdministratorId;
        row.initiatorErpId = initiator;
        row.receivingHeadErpId = head;
    }

    private async loadWritable(ctx: RequestContext, id: number): Promise<TerritoryTransferRequest> {
        const row = await this.connection
            .getRepository(ctx, TerritoryTransferRequest)
            .findOneBy({ id });
        if (!row) throw new EntityNotFoundError('TerritoryTransferRequest', id);
        await this.scopes.loadWritable(ctx, row.fromTerritoryId);
        return row;
    }

    // The source must be writable for the caller, the target any territory of the channel; both active and in one channel.
    private async pair(ctx: RequestContext, fromId: number, toId: number): Promise<Pair> {
        if (fromId === toId) throw new UserInputError('Choose another territory');
        const from = await this.scopes.loadWritable(ctx, fromId);
        // Any territory of the channel is a target, whatever its department.
        const to = await this.connection.getRepository(ctx, Territory).findOneBy({ id: toId });
        if (!to) throw new EntityNotFoundError('Territory', toId);
        if (from.status !== 'active' || to.status !== 'active') {
            throw new UserInputError('Both territories must be active');
        }
        if (from.type !== 'primary' || to.type !== 'primary') {
            throw new UserInputError('Only primary territories support transfers');
        }
        if (from.channelId !== to.channelId) {
            throw new UserInputError('The territories belong to different sales channels');
        }
        return { from, to };
    }

    private async snapshot(
        ctx: RequestContext,
        from: Territory,
        ids: number[],
        day: string,
    ): Promise<TerritoryTransferRequest['counterparties']> {
        const qb = await this.counterparties.visibleFilteredQb(ctx, {});
        const visible = await getManyBounded(
            qb.andWhere('c.id IN (:...transferIds)', { transferIds: ids }),
            MEMBER_BATCH_LIMIT,
        );
        if (visible.length !== ids.length) throw new UserInputError('Unknown counterparty');
        const inactive = visible.filter(c => !c.isActive);
        if (inactive.length > 0) {
            throw new UserInputError(
                `An inactive counterparty is closed, not moved: ${inactive.map(c => c.id).join(', ')}`,
            );
        }
        const records = await findBounded(
            this.connection.getRepository(ctx, TerritoryMember),
            { where: { channelId: from.channelId, kind: 'primary', counterpartyId: In(ids) } },
            MEMBER_BATCH_LIMIT * 20,
        );
        const { problems } = planMove(
            records.map(r => ({ ...r, id: Number(r.id) })),
            ids,
            Number(from.id),
            day,
        );
        if (problems.length > 0) throw new UserInputError(problems.join('; '));
        return visible.map(c => ({
            counterpartyId: Number(c.id),
            erpId: c.erpId,
            name: c.shortName || c.legalName,
        }));
    }
}
