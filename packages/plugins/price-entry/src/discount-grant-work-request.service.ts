import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection, UserInputError } from '@vendure/core';
import { randomUUID } from 'crypto';
import { In } from 'typeorm';
import { AccessScopeService } from '@mivend/plugin-access-control';
import { ChecksService, MANAGER_STAGES, MANAGER_SUBJECT_TYPE } from '@mivend/plugin-checks';
import type { ManagerActionSubject } from '@mivend/plugin-checks';
import { Contract, ContractCommitment, Counterparty } from '@mivend/plugin-counterparty';
import { NumberingService } from '@mivend/plugin-numbering';

import { assertBenefit, benefitTypeOf, isMarkup, isPriceBenefit } from './discount-benefit';
import { GrantBenefitService } from './grant-benefit.service';
import { DiscountGrantRequest } from './discount-grant-request.entity';
import type {
    DiscountGrantInput,
    DiscountGrantPayload,
    DiscountGrantRequestResult,
} from './discount-grant.types';
import type { DiscountRegistryEntry } from './discount-registry-entry.entity';
import { DiscountRegistryService } from './discount-registry.service';
import { DocumentScopePort } from './document-scope.port';
import { GrantBelowFloorService } from './grant-below-floor.service';
import { assertNamedParties } from './grant-party-check';
import { GrantRequestPort } from './grant-request.port';
import type { SpecialTermsFilingParams } from './special-terms-commitment.check';
import { SpecialTermsCapService } from './special-terms-cap.service';
import { type SpecialTermsRules, validateSpecialTerms } from './special-terms-validation';

export const MAX_GRANT_COUNTERPARTIES = 500;
const COMMITMENT_REFUSED =
    'The commitment is unknown, inactive or not one of the picked counterparties';

const STORING_RULES: SpecialTermsRules = {
    requireOpenPeriod: false,
    requireCommitment: false,
    requireLevel: false,
};

export interface ResolvedCommitment {
    id: number;
    number: string;
    contractNumber: string;
}

export interface PreparedGrant {
    ids: string[];
    commitment: ResolvedCommitment | null;
    payload: DiscountGrantPayload;
    needsFloorApproval: boolean;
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
        private readonly checks: ChecksService,
        private readonly belowFloor: GrantBelowFloorService,
        private readonly benefits: GrantBenefitService,
        private readonly caps: SpecialTermsCapService,
        private readonly scopes: DocumentScopePort = new DocumentScopePort(),
    ) {}

    async file(
        ctx: RequestContext,
        input: DiscountGrantInput,
        counterpartyIds: string[],
    ): Promise<DiscountGrantRequestResult> {
        const { request, entry } = await this.fileRequest(ctx, input, counterpartyIds, false);
        if (input.supersedesDiscountRuleId) {
            await this.scopes.inherit(ctx, input.supersedesDiscountRuleId, request.uuid);
        }
        return { id: String(entry.id), number: request.number, status: entry.status };
    }

    // A promotion for all customers is not tied to a contract commitment, so the policy is not asked; terms for named customers are special terms and always are.
    async fileRequest(
        ctx: RequestContext,
        input: DiscountGrantInput,
        counterpartyIds: string[],
        commitmentFree: boolean,
    ): Promise<{ request: DiscountGrantRequest; entry: DiscountRegistryEntry }> {
        const initiatorErpId = await this.accessScope.getActorErpId(ctx);
        if (!initiatorErpId) {
            throw new UserInputError(
                'Your account has no ERP id, so a discount grant cannot be sent for approval',
            );
        }
        const rules = await this.filingRules(ctx, input, counterpartyIds, commitmentFree);
        const created = await this.create(
            ctx,
            input,
            counterpartyIds,
            initiatorErpId,
            undefined,
            rules,
        );
        await this.port.enqueue(ctx, Number(created.request.id));
        return created;
    }

    async filingRules(
        ctx: RequestContext,
        input: DiscountGrantInput,
        counterpartyIds: string[],
        commitmentFree: boolean,
    ): Promise<SpecialTermsRules> {
        const skipped = commitmentFree && counterpartyIds.length === 0;
        return {
            requireOpenPeriod: true,
            requireCommitment: skipped ? false : await this.needsExceptionReason(ctx, input),
            // A marketing activity is not special terms: no commitment level, no caps.
            requireLevel: !commitmentFree,
        };
    }

    // No link: the policy decides; `block` refuses, a softer consequence asks for a reason, no finding asks for nothing.
    private async needsExceptionReason(
        ctx: RequestContext,
        input: DiscountGrantInput,
    ): Promise<boolean> {
        if (input.contractCommitmentId) return false;
        const actor = await this.accessScope.getActorIdentity(ctx);
        const subject: ManagerActionSubject<SpecialTermsFilingParams> = {
            ...actor,
            params: { hasCommitmentLink: false },
        };
        const { findings, strongestConsequence } = await this.checks.evaluate(
            ctx,
            MANAGER_SUBJECT_TYPE,
            subject,
            MANAGER_STAGES.fileSpecialTerms,
        );
        if (strongestConsequence === 'block') {
            throw new UserInputError(
                'Special terms need a link to a contract commitment; the policy does not allow filing without one',
            );
        }
        return findings.length > 0;
    }

    async prepare(
        ctx: RequestContext,
        input: DiscountGrantInput,
        counterpartyIds: string[],
        rules: SpecialTermsRules,
    ): Promise<PreparedGrant> {
        const ids = [...new Set(counterpartyIds)];
        validateSpecialTerms(input, rules);
        assertBenefit(input, () => ctx.channel.defaultCurrencyCode, true);
        const thresholds = input.minWeightKg != null || input.minAmount != null || !!input.ladder;
        if ((isPriceBenefit(input) || isMarkup(input)) && thresholds) {
            throw new UserInputError('Only a discount can have a weight or amount threshold');
        }
        if (isMarkup(input) && ids.length === 0) {
            throw new UserInputError('A markup is given to named counterparties only');
        }
        await this.benefits.assertProducts(ctx, input.productIds, input);
        await this.benefits.assertPriceList(ctx, input);
        const commitment = await this.resolveCommitment(ctx, input.contractCommitmentId, ids);
        await this.assertCounterparties(ctx, ids);
        const floorLines = (await this.belowFloor.plan(ctx, input, ids)) ?? [];
        const needsFloorApproval = floorLines.length > 0;
        const approvalPercent = await this.benefits.approvalPercent(ctx, input);
        if (rules.requireLevel) {
            await this.caps.assertWithinCaps(ctx, {
                commitmentLevel: input.commitmentLevel,
                percent: approvalPercent ?? input.percent,
                validFrom: input.validFrom,
                validTo: input.validTo,
            });
        }
        const payload: DiscountGrantPayload = {
            ...input,
            benefitType: benefitTypeOf(input),
            ...(approvalPercent !== null && { approvalPercent }),
            facetCode: input.facetCode ?? null,
            facetValueCode: input.facetValueCode ?? null,
            minWeightKg: input.minWeightKg ?? null,
            minAmount: input.minAmount ?? null,
            ...(input.ladder?.metric === 'amount' &&
                !input.currencyCode && { currencyCode: ctx.channel.defaultCurrencyCode }),
            supersedesDiscountRuleId: input.supersedesDiscountRuleId ?? null,
            counterpartyIds: ids,
            requestedByJustification: input.justification,
            allowsBelowFloor: needsFloorApproval,
            ...(needsFloorApproval && { floorLines }),
        };
        return { ids, commitment, payload, needsFloorApproval };
    }

    async create(
        ctx: RequestContext,
        input: DiscountGrantInput,
        counterpartyIds: string[],
        initiatorErpId: string,
        ruleErpId?: string,
        rules: SpecialTermsRules = STORING_RULES,
    ): Promise<{ request: DiscountGrantRequest; entry: DiscountRegistryEntry }> {
        const { ids, commitment, payload, needsFloorApproval } = await this.prepare(
            ctx,
            input,
            counterpartyIds,
            rules,
        );
        const uuid = randomUUID();
        const number = await this.numbering.next(ctx, 'discount-grant');
        const initiator = await this.accessScope.getActorAdministrator(ctx);
        const request = await this.connection.getRepository(ctx, DiscountGrantRequest).save(
            new DiscountGrantRequest({
                uuid,
                number,
                version: 1,
                status: 'submitted',
                payload,
                ruleErpId: ruleErpId ?? `portal-${uuid}`,
                initiatorErpId,
                initiatorAdministratorId: initiator?.id ?? null,
                title: input.title?.trim() || null,
                allowsBelowFloor: needsFloorApproval,
                floorRequired: needsFloorApproval ? 1 : 0,
                contractCommitmentId: commitment?.id ?? null,
                commitmentExceptionReason: input.commitmentExceptionReason?.trim() || null,
            }),
        );
        const entry = await this.registry.createFromRequest(ctx, {
            initiator: initiator && { administratorId: initiator.id, name: initiator.name },
            grantRequestId: request.id,
            ruleErpId: request.ruleErpId,
            number,
            priceTypeCode: input.priceTypeCode,
            facetCode: input.facetCode ?? null,
            facetValueCode: input.facetValueCode ?? null,
            percent: benefitTypeOf(input) === 'fixed-price' ? null : input.percent,
            benefitType: benefitTypeOf(input),
            fixedPrice: input.fixedPrice ?? null,
            currencyCode: input.currencyCode ?? null,
            productIds: input.productIds?.length ? input.productIds.map(String) : null,
            validFrom: new Date(input.validFrom),
            validTo: new Date(input.validTo),
            justification: input.justification,
            counterpartyIds: ids,
            title: request.title,
            contractCommitmentId: commitment?.id ?? null,
            contractNumber: commitment?.contractNumber ?? null,
            commitmentNumber: commitment?.number ?? null,
            commitmentExceptionReason: request.commitmentExceptionReason,
            commitmentMissAction: input.commitmentMissAction ?? null,
            commitmentLevel: input.commitmentLevel ?? null,
            allowsBelowFloor: request.allowsBelowFloor,
            template: input.template ?? null,
        });
        return { request, entry };
    }

    async assertParties(
        ctx: RequestContext,
        ids: string[],
        partnerId: string | null | undefined,
        sending: boolean,
    ): Promise<void> {
        if (sending && partnerId && ids.length === 0) {
            throw new UserInputError('Pick counterparties of the chosen partner');
        }
        await assertNamedParties(this.connection, this.accessScope, ctx, ids, partnerId);
    }

    async assertCounterparties(ctx: RequestContext, ids: string[]): Promise<void> {
        if (ids.length > MAX_GRANT_COUNTERPARTIES) {
            throw new UserInputError(
                `At most ${MAX_GRANT_COUNTERPARTIES} counterparties per grant`,
            );
        }
        const known = ids.length
            ? await this.connection
                  .getRepository(ctx, Counterparty)
                  .count({ where: { id: In(ids) } })
            : 0;
        if (known !== ids.length) {
            throw new UserInputError('A counterparty of the grant is unknown');
        }
    }

    async resolveCommitment(
        ctx: RequestContext,
        commitmentId: string | null | undefined,
        counterpartyIds: string[],
    ): Promise<ResolvedCommitment | null> {
        if (!commitmentId) return null;
        const commitment = await this.connection
            .getRepository(ctx, ContractCommitment)
            .findOne({ where: { id: Number(commitmentId), isActive: true } });
        const contract = commitment
            ? await this.connection
                  .getRepository(ctx, Contract)
                  .findOne({ where: { id: commitment.contractId } })
            : null;
        if (
            !commitment ||
            !contract ||
            !counterpartyIds.includes(String(contract.counterpartyId))
        ) {
            throw new UserInputError(COMMITMENT_REFUSED);
        }
        return {
            id: Number(commitment.id),
            number: commitment.number,
            contractNumber: contract.number,
        };
    }
}
