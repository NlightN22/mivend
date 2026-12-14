import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection, UserInputError } from '@vendure/core';
import { AccessScopeService } from '@mivend/plugin-access-control';
import { ContractEditService } from '@mivend/plugin-counterparty';
import type { Counterparty } from '@mivend/plugin-counterparty';
import { NumberingService } from '@mivend/plugin-numbering';
import { randomUUID } from 'crypto';
import { withAggregateLock } from 'shared';

import { ContractLimitChangeRequest } from '../entities/contract-limit-change-request.entity';
import { ContractLimitChangeTarget } from '../entities/contract-limit-change-target.entity';
import {
    buildPlan,
    MAX_JUSTIFICATION,
    MIN_JUSTIFICATION,
    parseRequests,
} from './contract-limit-plan';
import type { ContractLimitChangeInput, LimitChangePlan } from './contract-limit-plan';
import { ContractLimitRequestPort } from './contract-limit-request.port';
import { ContractLimitStateService } from './contract-limit-state.service';
import type { LimitState } from './contract-limit-state.service';
import type { ContractLimitRequest } from './contract-limit-caps';
import { upperLevelNeed } from './contract-limit-upper-levels';
import { ContractLimitUpperLevelsService } from './contract-limit-upper-levels.service';
import type { UpperLevels } from './contract-limit-upper-levels.service';

export function limitChangeLockKey(counterpartyId: number | string): string {
    return `contract-limit-change:${counterpartyId}`;
}

// Limits are ERP-owned figures; this is the only way mivend asks to change them, and nothing is written until the approval completes.
@Injectable()
export class ContractLimitChangeService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly edits: ContractEditService,
        private readonly accessScope: AccessScopeService,
        private readonly states: ContractLimitStateService,
        private readonly numbering: NumberingService,
        private readonly port: ContractLimitRequestPort,
        private readonly upper: ContractLimitUpperLevelsService,
    ) {}

    async preview(
        ctx: RequestContext,
        input: ContractLimitChangeInput,
    ): Promise<LimitChangePlan & { upperLevels: UpperLevels }> {
        const counterparty = await this.edits.writableCounterparty(ctx, input.counterpartyId);
        const requests = parseRequests(input.lines);
        const state = await this.states.load(ctx, counterparty);
        const plan = this.build(state, requests, counterparty, ctx.channel.defaultCurrencyCode);
        const need = upperLevelNeed(state.states, requests, state.partner);
        return {
            ...plan,
            upperLevels: await this.upper.describe(ctx, need, state.partner?.partnerId ?? null),
        };
    }

    async request(
        ctx: RequestContext,
        input: ContractLimitChangeInput,
    ): Promise<ContractLimitChangeRequest> {
        const justification = (input.justification ?? '').trim();
        if (justification.length < MIN_JUSTIFICATION || justification.length > MAX_JUSTIFICATION) {
            throw new UserInputError(
                `A justification of ${MIN_JUSTIFICATION} to ${MAX_JUSTIFICATION} characters is required`,
            );
        }
        const initiatorErpId = await this.accessScope.getActorErpId(ctx);
        if (!initiatorErpId) {
            throw new UserInputError(
                'Your account has no ERP id, so a limit change cannot be sent for approval',
            );
        }
        const counterparty = await this.edits.writableCounterparty(ctx, input.counterpartyId);
        const currency = ctx.channel.defaultCurrencyCode;
        return withAggregateLock(
            this.connection,
            ctx,
            limitChangeLockKey(counterparty.id),
            async tx => {
                const plan = await this.plan(tx, counterparty, input, currency);
                if (plan.violations.length > 0) {
                    throw new UserInputError(plan.violations.map(v => v.message).join('; '));
                }
                await this.assertNoOpenRequest(tx, plan);
                const repo = this.connection.getRepository(tx, ContractLimitChangeRequest);
                const saved = await repo.save(
                    new ContractLimitChangeRequest({
                        uuid: randomUUID(),
                        number: await this.numbering.next(tx, 'contract-limit-change'),
                        version: 1,
                        status: 'submitted',
                        counterpartyId: Number(counterparty.id),
                        initiatorErpId,
                        payload: {
                            currency: plan.currency,
                            justification,
                            counterpartyName: counterparty.shortName || counterparty.legalName,
                            lines: plan.lines,
                        },
                    }),
                );
                await this.connection.getRepository(tx, ContractLimitChangeTarget).insert(
                    plan.lines
                        .filter(l => l.contractId !== null)
                        .map(l => ({
                            requestId: Number(saved.id),
                            contractId: Number(l.contractId),
                            open: true,
                        })),
                );
                await this.port.enqueue(tx, Number(saved.id));
                return saved;
            },
        );
    }

    private async plan(
        ctx: RequestContext,
        counterparty: Counterparty,
        input: ContractLimitChangeInput,
        currency: string,
    ): Promise<LimitChangePlan> {
        const requests = parseRequests(input.lines);
        const state = await this.states.load(ctx, counterparty);
        return this.build(state, requests, counterparty, currency);
    }

    private build(
        state: LimitState,
        requests: ContractLimitRequest[],
        counterparty: Counterparty,
        currency: string,
    ): LimitChangePlan {
        return buildPlan(
            state,
            requests,
            { erpId: counterparty.erpId, name: counterparty.shortName || counterparty.legalName },
            currency,
        );
    }

    private async assertNoOpenRequest(ctx: RequestContext, plan: LimitChangePlan): Promise<void> {
        const ids = plan.lines.flatMap(l => (l.contractId === null ? [] : [l.contractId]));
        const open = await this.connection
            .getRepository(ctx, ContractLimitChangeTarget)
            .createQueryBuilder('t')
            .where('t.open = true AND t.contractId IN (:...ids)', { ids })
            .getCount();
        if (open > 0) {
            throw new UserInputError(
                'A limit change request for one of these contracts is already open',
            );
        }
    }
}
