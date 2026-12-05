import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection, UserInputError } from '@vendure/core';
import { NumberingService } from '@mivend/plugin-numbering';
import { withAggregateLock } from 'shared';

import { AdministratorDirectory } from '../administrator-directory';
import { entityId } from '../entity-id';
import { TerritoryTransferRequest } from '../entities/territory-transfer-request.entity';
import { channelLockKey } from '../territory-member.service';
import { TerritoryScopeService } from '../territory-scope.service';
import { TransferPairService, type TransferPair } from '../transfer-pair.service';
import { ProductTransferPlanService } from './product-transfer-plan.service';
import { describeBlockers, normalizeSelection } from './product-transfer-rules';
import { ProductTransferSqlService } from './product-transfer-sql.service';
import {
    MAX_PRODUCT_REASON,
    PREVIEW_PRODUCTS,
    type CreateProductTransferInput,
    type ProductTransferInput,
    type ProductTransferPreviewDto,
} from './product-transfer-types';

// Preview and creation of a product range transfer; submit, cancel and the result are the common transfer ones.
@Injectable()
export class ProductTransferService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly pairs: TransferPairService,
        private readonly scopes: TerritoryScopeService,
        private readonly plans: ProductTransferPlanService,
        private readonly sql: ProductTransferSqlService,
        private readonly numbering: NumberingService,
        private readonly directory: AdministratorDirectory,
    ) {}

    async preview(
        ctx: RequestContext,
        input: ProductTransferInput,
    ): Promise<ProductTransferPreviewDto> {
        const selection = normalizeSelection(input.selection);
        const { from, to } = await this.pair(ctx, input);
        const day = await this.plans.boundary(ctx, from, to);
        const plan = await this.plans.plan(ctx, from, to, selection, day);
        const head = to.headAdministratorId;
        const names = await this.directory.names(ctx, [head]);
        const products = await this.sql.products(ctx, plan.productIds);
        return {
            effectiveDate: day,
            receivingHeadAdministratorId: head,
            receivingHeadName: names.get(head) ?? null,
            productCount: plan.productIds.length,
            products: products
                .slice(0, PREVIEW_PRODUCTS)
                .map(p => ({ id: String(p.productId), erpId: p.erpId, name: p.name })),
            customers: await this.sql.customers(ctx, Number(from.id), Number(to.id), day),
            blockers: plan.blockers,
            conflicts: plan.conflicts,
        };
    }

    async create(
        ctx: RequestContext,
        input: CreateProductTransferInput,
    ): Promise<TerritoryTransferRequest> {
        const reason = input.reason.trim();
        if (!reason || reason.length > MAX_PRODUCT_REASON) {
            throw new UserInputError(
                `The reason is required, at most ${MAX_PRODUCT_REASON} characters`,
            );
        }
        const selection = normalizeSelection(input.selection);
        const { from } = await this.pair(ctx, input);
        const actor = (await this.scopes.resolve(ctx)).administratorId;
        if (!actor) throw new UserInputError('Your account is not an administrator');
        return withAggregateLock(
            this.connection,
            ctx,
            channelLockKey(from.channelId),
            async txCtx => {
                const pair = await this.pair(txCtx, input);
                const day = await this.plans.boundary(txCtx, pair.from, pair.to);
                const plan = await this.plans.plan(txCtx, pair.from, pair.to, selection, day);
                if (plan.blockers.length > 0) {
                    throw new UserInputError(describeBlockers(plan.blockers));
                }
                const fromId = Number(pair.from.id);
                const toId = Number(pair.to.id);
                const customers = await this.sql.customers(txCtx, fromId, toId, day);
                return this.connection.getRepository(txCtx, TerritoryTransferRequest).save(
                    new TerritoryTransferRequest({
                        number: await this.numbering.next(txCtx, 'territory-transfer'),
                        kind: 'product',
                        fromTerritoryId: fromId,
                        toTerritoryId: toId,
                        channelId: pair.from.channelId,
                        counterparties: [],
                        productMove: {
                            selection,
                            productIds: plan.productIds,
                            products: await this.sql.products(txCtx, plan.productIds),
                            affectedCustomers:
                                customers.fallbackCount +
                                customers.movingCount +
                                customers.gainingCount,
                        },
                        reason,
                        effectiveDate: day,
                        status: 'draft',
                        version: 1,
                        initiatorAdministratorId: actor,
                    }),
                );
            },
        );
    }

    private pair(ctx: RequestContext, input: ProductTransferInput): Promise<TransferPair> {
        return this.pairs.load(
            ctx,
            entityId(input.fromTerritoryId),
            entityId(input.toTerritoryId),
            'product',
        );
    }
}
