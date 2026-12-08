import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection, UserInputError } from '@vendure/core';
import { randomUUID } from 'crypto';
import { In } from 'typeorm';
import { AccessScopeService } from '@mivend/plugin-access-control';
import { Counterparty } from '@mivend/plugin-counterparty';
import { NumberingService } from '@mivend/plugin-numbering';

import { DiscountGrantRequest } from './discount-grant-request.entity';
import type { DiscountGrantInput, DiscountGrantPayload } from './discount-grant.types';
import type { DiscountRegistryEntry } from './discount-registry-entry.entity';
import { DiscountRegistryService } from './discount-registry.service';
import { GrantRequestPort } from './grant-request.port';

export const MAX_GRANT_COUNTERPARTIES = 500;

export interface DiscountGrantRequestResult {
    id: string;
    number: string;
    status: string;
}

// Files a grant in the approvals service (no counterparties means company-wide): the request row, its registry entry and the outbox row commit together.
@Injectable()
export class DiscountGrantWorkRequestService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly accessScope: AccessScopeService,
        private readonly numbering: NumberingService,
        private readonly registry: DiscountRegistryService,
        private readonly port: GrantRequestPort,
    ) {}

    async file(
        ctx: RequestContext,
        input: DiscountGrantInput,
        counterpartyIds: string[],
    ): Promise<DiscountGrantRequestResult> {
        const initiatorErpId = await this.accessScope.getActorErpId(ctx);
        if (!initiatorErpId) {
            throw new UserInputError(
                'Your account has no ERP id, so a discount grant cannot be sent for approval',
            );
        }
        const { request, entry } = await this.create(ctx, input, counterpartyIds, initiatorErpId);
        await this.port.enqueue(ctx, Number(request.id));
        return { id: String(entry.id), number: request.number, status: entry.status };
    }

    // Writes the request row and its registry entry without sending anything; the dev seed uses it directly.
    async create(
        ctx: RequestContext,
        input: DiscountGrantInput,
        counterpartyIds: string[],
        initiatorErpId: string,
        ruleErpId?: string,
    ): Promise<{ request: DiscountGrantRequest; entry: DiscountRegistryEntry }> {
        const ids = [...new Set(counterpartyIds)];
        if (ids.length > MAX_GRANT_COUNTERPARTIES) {
            throw new UserInputError(
                `At most ${MAX_GRANT_COUNTERPARTIES} counterparties per grant`,
            );
        }
        if (!(input.percent > 0 && input.percent <= 100)) {
            throw new UserInputError('The percent must be above 0 and at most 100');
        }
        const known = ids.length
            ? await this.connection
                  .getRepository(ctx, Counterparty)
                  .count({ where: { id: In(ids) } })
            : 0;
        if (known !== ids.length)
            throw new UserInputError('A counterparty of the grant is unknown');

        const uuid = randomUUID();
        const number = await this.numbering.next(ctx, 'discount-grant');
        const payload: DiscountGrantPayload = {
            ...input,
            facetCode: input.facetCode ?? null,
            facetValueCode: input.facetValueCode ?? null,
            minWeightKg: input.minWeightKg ?? null,
            minAmount: input.minAmount ?? null,
            supersedesDiscountRuleId: input.supersedesDiscountRuleId ?? null,
            counterpartyIds: ids,
            requestedByJustification: input.justification,
        };
        const request = await this.connection.getRepository(ctx, DiscountGrantRequest).save(
            new DiscountGrantRequest({
                uuid,
                number,
                version: 1,
                status: 'submitted',
                payload,
                ruleErpId: ruleErpId ?? `portal-${uuid}`,
                initiatorErpId,
            }),
        );
        const entry = await this.registry.createFromRequest(ctx, {
            approvalRequestId: null,
            grantRequestId: request.id,
            ruleErpId: request.ruleErpId,
            number,
            priceTypeCode: input.priceTypeCode,
            facetCode: input.facetCode ?? null,
            facetValueCode: input.facetValueCode ?? null,
            percent: input.percent,
            validFrom: new Date(input.validFrom),
            validTo: new Date(input.validTo),
            justification: input.justification,
            counterpartyIds: ids,
        });
        return { request, entry };
    }
}
