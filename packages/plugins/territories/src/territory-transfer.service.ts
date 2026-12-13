import { Injectable } from '@nestjs/common';
import {
    EntityNotFoundError,
    RequestContext,
    TransactionalConnection,
    UserInputError,
} from '@vendure/core';
import { Partner, PartnerScopeService } from '@mivend/plugin-partners';
import { NumberingService } from '@mivend/plugin-numbering';
import { ctxQueryBounded, findBounded } from 'shared';
import { In } from 'typeorm';

import { AdministratorDirectory } from './administrator-directory';
import { entityId } from './entity-id';
import { Territory } from './entities/territory.entity';
import { PartnerTerritoryMember } from './entities/partner-territory-member.entity';
import { TerritoryTransferRequest } from './entities/territory-transfer-request.entity';
import { TerritoryScopeService } from './territory-scope.service';
import { ProductTransferApplyService } from './product/product-transfer-apply.service';
import { TerritoryTransferApplyService } from './territory-transfer-apply.service';
import { TransferPairService } from './transfer-pair.service';
import { MEMBER_BATCH_LIMIT } from './member-limits';
import { TransferRequestPort } from './transfer-request.port';
import { planMove } from './transfer-rules';
import { TRANSFER_LEGACY_KEY } from './transfer-types';
import type {
    CreateTransferInput,
    TransferCounterparty,
    TransferPartner,
    TransferPreviewDto,
} from './transfer-types';

const MAX_REASON = 4000;

@Injectable()
export class TerritoryTransferService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly scopes: TerritoryScopeService,
        private readonly partnerScopes: PartnerScopeService,
        private readonly numbering: NumberingService,
        private readonly directory: AdministratorDirectory,
        private readonly apply: TerritoryTransferApplyService,
        private readonly port: TransferRequestPort,
        private readonly pairs: TransferPairService,
        private readonly products: ProductTransferApplyService,
    ) {}

    async preview(ctx: RequestContext, fromId: number, toId: number): Promise<TransferPreviewDto> {
        const { to } = await this.pairs.load(ctx, fromId, toId, 'primary');
        const head = to.headAdministratorId;
        const names = await this.directory.names(ctx, [head]);
        return {
            effectiveDate: this.apply.today(),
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
        const ids = [...new Set(input.partnerIds.map(entityId))];
        if (ids.length === 0 || ids.length > MEMBER_BATCH_LIMIT) {
            throw new UserInputError(`Choose from 1 to ${MEMBER_BATCH_LIMIT} partners`);
        }
        const { from, to } = await this.pairs.load(
            ctx,
            entityId(input.fromTerritoryId),
            entityId(input.toTerritoryId),
            'primary',
        );
        const actor = (await this.scopes.resolve(ctx)).administratorId;
        if (!actor) throw new UserInputError('Your account is not an administrator');
        return this.connection.withTransaction(ctx, async txCtx => {
            // Until the decision the request carries the day it was made; the move takes the day of the approval.
            const effectiveDate = this.apply.today();
            const snapshot = await this.snapshot(txCtx, from, ids, effectiveDate);
            return this.connection.getRepository(txCtx, TerritoryTransferRequest).save(
                new TerritoryTransferRequest({
                    number: await this.numbering.next(txCtx, 'territory-transfer'),
                    fromTerritoryId: Number(from.id),
                    toTerritoryId: Number(to.id),
                    channelId: from.channelId,
                    partners: snapshot.partners,
                    counterparties: snapshot.counterparties,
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
            if (row.kind !== 'product' && row.partners.length === 0) {
                throw new UserInputError(`${TRANSFER_LEGACY_KEY}: the request has no partners`);
            }
            const { to } = await this.pairs.load(
                txCtx,
                row.fromTerritoryId,
                row.toTerritoryId,
                row.kind === 'product' ? 'product' : 'primary',
            );
            if (row.kind === 'product') {
                const checked = await this.products.check(txCtx, row);
                if (!('plan' in checked)) throw new UserInputError(checked.problems.join('; '));
                row.effectiveDate = checked.day;
            } else {
                row.effectiveDate = this.apply.today();
            }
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

    private async snapshot(
        ctx: RequestContext,
        from: Territory,
        ids: number[],
        day: string,
    ): Promise<{ partners: TransferPartner[]; counterparties: TransferCounterparty[] }> {
        const found = await findBounded(
            this.connection.getRepository(ctx, Partner),
            { where: { id: In(ids) } },
            MEMBER_BATCH_LIMIT,
        );
        if (found.length !== ids.length) throw new UserInputError('Unknown partner');
        await this.partnerScopes.assertCanWriteAll(ctx, found);
        const inactive = found.filter(
            p => p.status !== 'active' || p.retiredIntoPartnerId !== null,
        );
        if (inactive.length > 0) {
            throw new UserInputError(
                `An inactive partner is closed, not moved: ${inactive.map(p => p.id).join(', ')}`,
            );
        }
        const records = await findBounded(
            this.connection.getRepository(ctx, PartnerTerritoryMember),
            { where: { channelId: from.channelId, kind: 'primary', partnerId: In(ids) } },
            MEMBER_BATCH_LIMIT * 20,
        );
        const { problems } = planMove(
            records.map(r => ({ ...r, id: Number(r.id) })),
            ids,
            Number(from.id),
            day,
        );
        if (problems.length > 0) throw new UserInputError(problems.join('; '));
        const behind = await ctxQueryBounded<TransferCounterparty>(
            this.connection,
            ctx,
            `SELECT c.id AS "counterpartyId", c."erpId", COALESCE(NULLIF(c."shortName", ''), c."legalName") AS name
               FROM partner_counterparty pc JOIN counterparty c ON c.id = pc."counterpartyId"
              WHERE pc."partnerId" = ANY($1::int[]) AND pc."validFrom" <= $2::date
                AND (pc."validTo" IS NULL OR pc."validTo" > $2::date)
              ORDER BY c.id`,
            [ids, day],
            MEMBER_BATCH_LIMIT * 20,
        );
        return {
            partners: found.map(p => ({
                partnerId: Number(p.id),
                partnerUuid: p.uuid,
                number: p.number,
                name: p.name,
            })),
            counterparties: behind.map(c => ({ ...c, counterpartyId: Number(c.counterpartyId) })),
        };
    }
}
