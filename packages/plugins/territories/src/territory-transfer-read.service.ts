import { Injectable } from '@nestjs/common';
import { EntityNotFoundError, RequestContext, TransactionalConnection } from '@vendure/core';
import { clampSkip, clampTake, findBounded } from 'shared';
import { In } from 'typeorm';

import { entityId } from './entity-id';
import { Territory } from './entities/territory.entity';
import { TerritoryTransferRequest } from './entities/territory-transfer-request.entity';
import { TerritoryReadService } from './territory-read.service';
import type { TransferListOptions, TransferRequestDto } from './transfer-types';

const NAME_CEILING = 400;

interface NamedRow {
    request: TerritoryTransferRequest;
    fromName: string;
    toName: string;
}

// The requests of a territory (as source or target), readable by whoever reads that territory.
@Injectable()
export class TerritoryTransferReadService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly territories: TerritoryReadService,
    ) {}

    async list(
        ctx: RequestContext,
        territoryId: number,
        options: TransferListOptions | null | undefined,
    ): Promise<{ items: TransferRequestDto[]; totalItems: number }> {
        if (!(await this.territories.get(ctx, territoryId))) {
            throw new EntityNotFoundError('Territory', territoryId);
        }
        const qb = this.connection
            .getRepository(ctx, TerritoryTransferRequest)
            .createQueryBuilder('r')
            .where('"r"."fromTerritoryId" = :territoryId OR "r"."toTerritoryId" = :territoryId', {
                territoryId,
            });
        const totalItems = await qb.getCount();
        const take = clampTake(options?.take ?? undefined);
        if (take === 0) return { items: [], totalItems };
        const rows = await qb
            .orderBy('"r"."createdAt"', 'DESC')
            .addOrderBy('"r"."id"', 'DESC')
            .offset(clampSkip(options?.skip ?? undefined))
            .limit(take)
            .getMany();
        return { items: await this.named(ctx, rows), totalItems };
    }

    async get(ctx: RequestContext, id: string): Promise<TransferRequestDto> {
        const row = await this.connection
            .getRepository(ctx, TerritoryTransferRequest)
            .findOneBy({ id: entityId(id) });
        if (!row || !(await this.territories.get(ctx, row.fromTerritoryId))) {
            throw new EntityNotFoundError('TerritoryTransferRequest', id);
        }
        return (await this.named(ctx, [row]))[0];
    }

    private async named(
        ctx: RequestContext,
        rows: TerritoryTransferRequest[],
    ): Promise<TransferRequestDto[]> {
        const ids = [...new Set(rows.flatMap(r => [r.fromTerritoryId, r.toTerritoryId]))];
        const names = new Map<number, string>();
        if (ids.length > 0) {
            const found = await findBounded(
                this.connection.getRepository(ctx, Territory),
                { where: { id: In(ids) }, select: { id: true, name: true } },
                NAME_CEILING,
            );
            for (const t of found) names.set(Number(t.id), t.name);
        }
        return rows.map(request =>
            toDto({
                request,
                fromName: names.get(request.fromTerritoryId) ?? '',
                toName: names.get(request.toTerritoryId) ?? '',
            }),
        );
    }
}

export function toDto({ request: r, fromName, toName }: NamedRow): TransferRequestDto {
    return {
        id: String(r.id),
        uuid: r.uuid,
        number: r.number,
        kind: r.kind,
        productCount: r.productMove?.productIds.length ?? 0,
        products: (r.productMove?.products ?? []).map(p => ({
            id: String(p.productId),
            erpId: p.erpId,
            name: p.name,
        })),
        affectedCustomerCount: r.productMove?.affectedCustomers ?? 0,
        fromTerritoryId: String(r.fromTerritoryId),
        fromTerritoryName: fromName,
        toTerritoryId: String(r.toTerritoryId),
        toTerritoryName: toName,
        counterparties: r.counterparties.map(c => ({
            ...c,
            counterpartyId: String(c.counterpartyId),
        })),
        counterpartyCount: r.counterparties.length,
        reason: r.reason,
        effectiveDate: r.effectiveDate,
        status: r.status,
        approvalId: r.approvalId,
        statusReason: r.statusReason,
        initiatorAdministratorId: r.initiatorAdministratorId,
        receivingHeadAdministratorId: r.receivingHeadAdministratorId,
        createdAt: r.createdAt,
    };
}
