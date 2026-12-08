import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection, UserInputError } from '@vendure/core';
import { In } from 'typeorm';
import { Counterparty } from '@mivend/plugin-counterparty';

import { DiscountGrantApplyService } from './discount-grant-apply.service';
import { DiscountGrantRequest } from './discount-grant-request.entity';
import { DiscountGrantWorkRequestService } from './discount-grant-work-request.service';
import type { DiscountGrantInput } from './discount-grant.types';

export type SeedGrantDecision = 'approved' | 'rejected' | 'pending';

export interface SeedGrantInput {
    key: string;
    counterpartyErpIds: string[];
    priceTypeCode: string;
    percent: number;
    validFrom?: string;
    validTo: string;
    justification: string;
    decision: SeedGrantDecision;
}

const SEED_INITIATOR = 'seed';

// Dev/test seeding: files a grant (customer or company-wide) and settles it through the production apply code; nothing is sent to the approvals service.
@Injectable()
export class DiscountGrantSeedService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly work: DiscountGrantWorkRequestService,
        private readonly apply: DiscountGrantApplyService,
    ) {}

    async seed(ctx: RequestContext, input: SeedGrantInput): Promise<void> {
        const ruleErpId = `seed-grant-${input.key}`;
        const existing = await this.connection
            .getRepository(ctx, DiscountGrantRequest)
            .findOne({ where: { ruleErpId } });
        if (existing) return;
        const counterparties = await this.connection
            .getRepository(ctx, Counterparty)
            .find({ where: { erpId: In(input.counterpartyErpIds) } });
        if (counterparties.length !== new Set(input.counterpartyErpIds).size) {
            throw new UserInputError(`A counterparty of the seed grant ${input.key} is unknown`);
        }
        const grant: DiscountGrantInput = {
            priceTypeCode: input.priceTypeCode,
            percent: input.percent,
            validFrom: input.validFrom ?? new Date().toISOString(),
            validTo: input.validTo,
            justification: input.justification,
        };
        const { request } = await this.work.create(
            ctx,
            grant,
            counterparties.map(c => String(c.id)),
            SEED_INITIATOR,
            ruleErpId,
        );
        if (input.decision === 'pending') return;
        const result = await this.apply.applyDecision(ctx, {
            requestId: Number(request.id),
            version: request.version,
            outcome: input.decision,
            comment: null,
        });
        if (!result.applied) throw new UserInputError(result.reason);
    }
}
