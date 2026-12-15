import { Injectable } from '@nestjs/common';
import {
    ForbiddenError,
    RequestContext,
    TransactionalConnection,
    UserInputError,
} from '@vendure/core';
import { AccessScopeService } from '@mivend/plugin-access-control';
import { ContractService, Counterparty, PortalPartnerGate } from '@mivend/plugin-counterparty';
import { ctxQuery } from 'shared';

import { evaluateReadiness } from './order-readiness.rules';
import type { ReadinessFacts, ReadinessItem } from './order-readiness.rules';

export interface OrderReadiness {
    ready: boolean;
    items: ReadinessItem[];
}

export const ORDER_NOT_READY = 'ORDER_NOT_READY';

// Facts the order needs to be created and sent to the ERP; one bounded read per fact, no per-row queries.
@Injectable()
export class OrderReadinessService {
    constructor(
        private connection: TransactionalConnection,
        private accessScope: AccessScopeService,
        private contracts: ContractService,
        private partners: PortalPartnerGate,
    ) {}

    async read(
        ctx: RequestContext,
        counterpartyId: string,
        tradingPointId: string | null = null,
    ): Promise<OrderReadiness> {
        const counterparty = await this.connection
            .getRepository(ctx, Counterparty)
            .findOne({ where: { id: counterpartyId } });
        if (!counterparty) throw new UserInputError('Counterparty not found');
        try {
            await this.accessScope.assertCounterpartyWritable(ctx, counterparty);
        } catch {
            throw new ForbiddenError();
        }
        const items = evaluateReadiness(await this.facts(ctx, counterparty, tradingPointId));
        return { ready: !items.some(i => i.severity === 'error'), items };
    }

    async assertCanStart(
        ctx: RequestContext,
        counterpartyId: string,
        tradingPointId: string | null,
    ): Promise<void> {
        const { items } = await this.read(ctx, counterpartyId, tradingPointId);
        const errors = items.filter(i => i.severity === 'error').map(i => i.code);
        if (errors.length > 0) throw new UserInputError(`${ORDER_NOT_READY}: ${errors.join(', ')}`);
    }

    private async facts(
        ctx: RequestContext,
        counterparty: Counterparty,
        tradingPointId: string | null,
    ): Promise<ReadinessFacts> {
        const contract = await this.contracts.resolveOrderContract(ctx, counterparty, null);
        const [priceTypeActive, hasTradingPoint, tradingPointValid, hasPartner] = await Promise.all(
            [
                this.priceTypeActive(ctx, contract?.priceTypeId ?? null),
                this.hasTradingPoint(ctx, String(counterparty.id)),
                this.tradingPointValid(ctx, String(counterparty.id), tradingPointId),
                this.partners.hasPartner(ctx, counterparty.id),
            ],
        );
        return {
            isActive: counterparty.isActive,
            erpId: counterparty.erpId,
            inn: counterparty.inn,
            legalName: counterparty.legalName,
            legalAddress: counterparty.legalAddress,
            hasContract: contract !== null,
            contractOrganizationId: contract?.organizationId ?? null,
            contractPriceTypeId: contract?.priceTypeId ?? null,
            priceTypeActive,
            hasPartner,
            hasTradingPoint,
            tradingPointValid,
        };
    }

    private async priceTypeActive(
        ctx: RequestContext,
        externalId: string | null,
    ): Promise<boolean> {
        if (!externalId) return false;
        const rows = await ctxQuery<unknown[]>(
            this.connection,
            ctx,
            `SELECT 1 FROM price_type WHERE "externalId" = $1 AND "isActive" = true LIMIT 1`,
            [externalId],
        );
        return rows.length > 0;
    }

    private async tradingPointValid(
        ctx: RequestContext,
        counterpartyId: string,
        tradingPointId: string | null,
    ): Promise<boolean> {
        if (!tradingPointId) return true;
        const rows = await ctxQuery<unknown[]>(
            this.connection,
            ctx,
            `SELECT 1 FROM trading_point WHERE id::text = $1 AND "counterpartyId"::text = $2
               AND "isActive" = true AND "customerStatus" = 'active' LIMIT 1`,
            [tradingPointId, counterpartyId],
        );
        return rows.length > 0;
    }

    private async hasTradingPoint(ctx: RequestContext, counterpartyId: string): Promise<boolean> {
        const rows = await ctxQuery<unknown[]>(
            this.connection,
            ctx,
            `SELECT 1 FROM trading_point WHERE "counterpartyId"::text = $1 AND "isActive" = true
               AND "customerStatus" = 'active' LIMIT 1`,
            [counterpartyId],
        );
        return rows.length > 0;
    }
}
