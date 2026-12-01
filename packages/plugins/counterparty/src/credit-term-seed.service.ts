import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection, UserInputError } from '@vendure/core';

import { CreditTermApplyService } from './credit-term-apply.service';
import { CreditTermService } from './credit-term.service';
import { Counterparty } from './entities/counterparty.entity';
import { CreditTermRequest } from './entities/credit-term-request.entity';

export interface SeedCreditTermInput {
    key: string;
    counterpartyErpId: string;
    requestedExtraDays: number;
    requestedAmount?: number | null;
    justification: string;
    decision: 'approved' | 'rejected' | 'pending';
}

const SEED_INITIATOR = 'seed';

// Dev/test seeding: files a term extension and settles it through the production apply code; nothing is sent to the approvals service.
@Injectable()
export class CreditTermSeedService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly terms: CreditTermService,
        private readonly apply: CreditTermApplyService,
    ) {}

    async seed(ctx: RequestContext, input: SeedCreditTermInput): Promise<void> {
        const initiator = `${SEED_INITIATOR}-${input.key}`;
        const existing = await this.connection
            .getRepository(ctx, CreditTermRequest)
            .findOne({ where: { initiatorErpId: initiator } });
        if (existing) return;
        const counterparty = await this.connection
            .getRepository(ctx, Counterparty)
            .findOne({ where: { erpId: input.counterpartyErpId } });
        if (!counterparty) {
            throw new UserInputError(`The counterparty of the seed term ${input.key} is unknown`);
        }
        const request = await this.terms.create(ctx, input, counterparty, initiator);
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
