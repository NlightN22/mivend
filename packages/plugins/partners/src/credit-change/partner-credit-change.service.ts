import { Injectable } from '@nestjs/common';
import {
    EntityNotFoundError,
    RequestContext,
    TransactionalConnection,
    UserInputError,
} from '@vendure/core';
import { AccessScopeService } from '@mivend/plugin-access-control';
import { NumberingService } from '@mivend/plugin-numbering';
import { randomUUID } from 'crypto';
import { withAggregateLock } from 'shared';

import { PartnerCreditChangeRequest } from '../entities/partner-credit-change-request.entity';
import type { Partner } from '../entities/partner.entity';
import { entityId } from '../entity-id';
import { MAX_JUSTIFICATION, MIN_JUSTIFICATION } from '../limit-change/contract-limit-plan';
import { canSeePartner } from '../partner-rules';
import { PartnerScopeService } from '../partner-scope.service';
import { partnerCreditPartnerLockKey } from './partner-credit-apply.service';
import { PartnerCreditLineError, PartnerCreditViolationError } from './partner-credit-errors';
import { PartnerCreditLevelsService } from './partner-credit-levels.service';
import { buildLinesPlan, parseContractLines } from './partner-credit-lines-plan';
import { buildPartnerCreditPlan } from './partner-credit-plan';
import { parseLimitMinor } from '../limit-change/contract-limit-caps';
import type { PartnerCreditChangeInput, PartnerCreditPlan } from './partner-credit-plan';
import { PartnerCreditRequestPort } from './partner-credit-request.port';
import { PartnerOwnerLookupService } from '../owner/partner-owner-lookup.service';
import { PartnerCreditStateService } from './partner-credit-state.service';

// The partner figures change only through this request; nothing is written until the approval completes.
@Injectable()
export class PartnerCreditChangeService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly accessScope: AccessScopeService,
        private readonly scopes: PartnerScopeService,
        private readonly states: PartnerCreditStateService,
        private readonly numbering: NumberingService,
        private readonly port: PartnerCreditRequestPort,
        private readonly owners: PartnerOwnerLookupService,
        private readonly levels: PartnerCreditLevelsService,
    ) {}

    async preview(
        ctx: RequestContext,
        input: PartnerCreditChangeInput,
    ): Promise<PartnerCreditPlan> {
        const { partner } = await this.writable(ctx, input.partnerId);
        return this.plan(ctx, partner, input, ctx.channel.defaultCurrencyCode);
    }

    async request(
        ctx: RequestContext,
        input: PartnerCreditChangeInput,
    ): Promise<PartnerCreditChangeRequest> {
        const justification = (input.justification ?? '').trim();
        if (justification.length < MIN_JUSTIFICATION || justification.length > MAX_JUSTIFICATION) {
            throw new UserInputError(
                `A justification of ${MIN_JUSTIFICATION} to ${MAX_JUSTIFICATION} characters is required`,
            );
        }
        const initiatorErpId = await this.accessScope.getActorErpId(ctx);
        if (!initiatorErpId) {
            throw new UserInputError(
                'Your account has no ERP id, so a credit change cannot be sent for approval',
            );
        }
        const { id } = await this.writable(ctx, input.partnerId);
        const currency = ctx.channel.defaultCurrencyCode;
        return withAggregateLock(
            this.connection,
            ctx,
            partnerCreditPartnerLockKey(id),
            async tx => {
                const { partner } = await this.states.load(tx, id);
                this.assertActive(partner);
                const plan = await this.plan(tx, partner, input, currency);
                if (plan.violations.length > 0) {
                    throw new PartnerCreditViolationError(plan.violations);
                }
                const repo = this.connection.getRepository(tx, PartnerCreditChangeRequest);
                if ((await repo.count({ where: { partnerId: id, status: 'submitted' } })) > 0) {
                    throw new PartnerCreditLineError(
                        'CREDIT_REQUEST_ALREADY_OPEN',
                        'A credit change request for this partner is already open',
                    );
                }
                const saved = await repo.save(
                    new PartnerCreditChangeRequest({
                        uuid: randomUUID(),
                        number: await this.numbering.next(tx, 'partner-credit-change'),
                        version: 1,
                        status: 'submitted',
                        partnerId: id,
                        initiatorErpId,
                        payload: {
                            currency: plan.currency,
                            justification,
                            partnerName: partner.name,
                            partnerNumber: partner.number,
                            currentAmount: plan.currentAmount,
                            requestedAmount: plan.requestedAmount,
                            currentTermDays: plan.currentTermDays,
                            requestedTermDays: plan.requestedTermDays,
                            ...(plan.lines.length > 0 && { lines: plan.lines }),
                        },
                    }),
                );
                await this.port.enqueue(tx, Number(saved.id));
                return saved;
            },
        );
    }

    private async plan(
        ctx: RequestContext,
        partner: Partner,
        input: PartnerCreditChangeInput,
        currency: string,
    ): Promise<PartnerCreditPlan> {
        this.assertActive(partner);
        const partnerId = Number(partner.id);
        const { state } = await this.states.load(ctx, partnerId);
        const requests = parseContractLines(input.contractLines ?? []);
        const stored = { amount: partner.creditLimitAmount, termDays: partner.creditTermDays };
        const base = buildPartnerCreditPlan(state, stored, input, currency, requests.length > 0);
        if (requests.length === 0) return base;
        const ids = await this.levels.counterpartiesOf(
            ctx,
            partnerId,
            requests.map(r => r.contractId),
        );
        const loaded = await this.levels.load(ctx, partnerId, ids);
        const now = { amountMinor: state.amountMinor, termDays: state.termDays };
        const requested = {
            amountMinor:
                base.requestedAmount === null ? null : parseLimitMinor(base.requestedAmount),
            termDays: base.requestedTermDays,
        };
        const plan = buildLinesPlan(loaded, requests, now, requested);
        if (
            !plan.changesContract &&
            requested.amountMinor === now.amountMinor &&
            requested.termDays === now.termDays
        ) {
            throw new UserInputError('The request changes nothing');
        }
        return {
            ...base,
            currency: plan.currency ?? base.currency,
            lines: plan.lines,
            violations: plan.violations,
        };
    }

    private assertActive(partner: Partner): void {
        if (partner.status !== 'active' || partner.retiredIntoPartnerId !== null) {
            throw new UserInputError('The partner is not active');
        }
    }

    // A partner outside the caller's scope answers like a missing one.
    private async writable(
        ctx: RequestContext,
        partnerId: string,
    ): Promise<{ id: number; partner: Partner }> {
        const id = entityId(partnerId);
        const { partner } = await this.states.load(ctx, id);
        const scope = await this.scopes.resolve(ctx, true);
        const owner = (await this.owners.ownersOf(ctx, [id])).get(id) ?? null;
        if (!canSeePartner(scope, owner)) {
            throw new EntityNotFoundError('Partner', id);
        }
        return { id, partner };
    }
}
