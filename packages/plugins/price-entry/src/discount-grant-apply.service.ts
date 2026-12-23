import { Injectable } from '@nestjs/common';
import { Logger, RequestContext, TransactionalConnection } from '@vendure/core';
import { withAggregateLock } from 'shared';
import { In } from 'typeorm';
import { Counterparty } from '@mivend/plugin-counterparty';

import { benefitTypeOf } from './discount-benefit';
import { DiscountGrant } from './discount-grant.entity';
import { GrantFloorLine } from './grant-floor-line.entity';
import { DiscountGrantRequest } from './discount-grant-request.entity';
import type { DiscountGrantRequestStatus } from './discount-grant-request.entity';
import { DiscountRegistryService } from './discount-registry.service';
import { DiscountRule } from './discount-rule.entity';
import { DiscountRuleService } from './discount-rule.service';
import type { DiscountGrantPayload } from './discount-grant.types';
import { ladderRules, priceTypesOf, typedRuleErpId } from './ladder-rules';
import { mechanicProductIds, productErpIds } from './quantity-mechanic';
import { quantityRules } from './quantity-rules';
import { loggerCtx } from './types';

export type GrantOutcome = 'approved' | 'rejected' | 'returned' | 'cancelled';

export type GrantComponent = 'grant' | 'floor';

export interface GrantDecision {
    requestId: number;
    version: number;
    outcome: GrantOutcome;
    comment: string | null;
    approvalId?: string | null;
    // The grant's own approval or one of its floor approvals; a grant that may go below the floor applies when all are approved.
    component?: GrantComponent;
}

export type GrantDecisionResult = { applied: true } | { applied: false; reason: string };

// Counts one approved component; true when the grant has every approval it needs.
export function allApproved(
    row: Pick<DiscountGrantRequest, 'floorRequired' | 'floorApproved' | 'grantApproved'>,
    component: GrantComponent,
): boolean {
    if (component === 'floor') row.floorApproved += 1;
    else row.grantApproved = true;
    return row.floorRequired === 0
        ? row.grantApproved
        : row.grantApproved && row.floorApproved >= row.floorRequired;
}

const MAX_REASON = 1000;
const EXPIRED_REASON = 'The approval finished after the validity end, the grant was not created';

// Creates the rule and the grant of an approved request and settles the status; all under the request lock, once.
@Injectable()
export class DiscountGrantApplyService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly rules: DiscountRuleService,
        private readonly registry: DiscountRegistryService,
    ) {}

    withRequestLock<T>(
        ctx: RequestContext,
        requestId: number,
        work: (txCtx: RequestContext) => Promise<T>,
    ): Promise<T> {
        return withAggregateLock(this.connection, ctx, `discount-grant-request:${requestId}`, work);
    }

    async applyDecision(ctx: RequestContext, input: GrantDecision): Promise<GrantDecisionResult> {
        return this.withRequestLock(ctx, input.requestId, async txCtx => {
            const repo = this.connection.getRepository(txCtx, DiscountGrantRequest);
            const row = await repo.findOneOrFail({
                where: { id: input.requestId },
                lock: { mode: 'pessimistic_write' },
            });
            if (row.status !== 'submitted' || !row.payload) {
                return { applied: false, reason: `The request is already ${row.status}` };
            }
            if (row.version !== input.version) {
                return { applied: false, reason: 'The result is for another version' };
            }
            const component = input.component ?? 'grant';
            if (
                input.outcome === 'approved' &&
                row.floorRequired > 0 &&
                !allApproved(row, component)
            ) {
                await repo.save(row);
                return { applied: true };
            }
            row.decidedAt = new Date();
            row.approvalId = input.approvalId ?? row.approvalId;
            row.statusReason = input.comment?.slice(0, MAX_REASON) ?? null;
            let status: DiscountGrantRequestStatus = input.outcome;
            let ruleId: number | undefined;
            if (input.outcome === 'approved') {
                if (new Date(row.payload.validTo).getTime() < Date.now()) {
                    status = 'expired';
                    row.statusReason = EXPIRED_REASON;
                } else {
                    ruleId = await this.materialize(txCtx, row);
                }
            }
            row.status = status;
            await repo.save(row);
            await this.registry.markGrantRequestDecided(
                txCtx,
                row.id,
                status === 'approved' ? 'materialized' : status,
                ruleId,
            );
            return { applied: true };
        });
    }

    private async materialize(txCtx: RequestContext, row: DiscountGrantRequest): Promise<number> {
        const { payload } = row;
        if (!payload) throw new Error(`Grant request ${String(row.id)} has no payload`);
        const counterpartyIds = payload.counterpartyIds ?? [];
        const counterparties = counterpartyIds.length
            ? await this.connection
                  .getRepository(txCtx, Counterparty)
                  .findBy({ id: In(counterpartyIds) })
            : [];
        if (counterparties.length !== new Set(counterpartyIds.map(String)).size) {
            Logger.warn(
                `Grant ${row.number}: ${counterpartyIds.length} counterparties requested, ${counterparties.length} found; the grant stays customer-scoped`,
                loggerCtx,
            );
        }
        // One rule set and one grant per price type; the first type keeps the document's own rule id.
        const types = priceTypesOf(payload);
        let first = 0;
        for (const [i, code] of types.entries()) {
            const erpId = i === 0 ? row.ruleErpId : typedRuleErpId(row.ruleErpId, code);
            const rule = await this.writeRules(txCtx, erpId, { ...payload, priceTypeCode: code });
            await this.saveGrant(txCtx, row, rule, counterparties);
            if (i === 0) first = Number(rule.id);
        }
        return first;
    }

    private async saveGrant(
        txCtx: RequestContext,
        row: DiscountGrantRequest,
        rule: DiscountRule,
        counterparties: Counterparty[],
    ): Promise<void> {
        const payload = row.payload as DiscountGrantPayload;
        const grants = this.connection.getRepository(txCtx, DiscountGrant);
        const floorLines = row.floorRequired > 0 ? (payload.floorLines ?? []) : [];
        const saved = await grants.save(
            grants.create({
                number: row.number,
                discountRuleId: String(rule.id),
                scopeType: (payload.counterpartyIds ?? []).length ? 'customer' : 'all',
                validTo: new Date(payload.validTo),
                sourceApprovalRequestId: row.uuid,
                counterparties,
                allowsBelowFloor: floorLines.length > 0,
            }),
        );
        if (floorLines.length === 0) return;
        const lines = this.connection.getRepository(txCtx, GrantFloorLine);
        await lines.save(
            floorLines.map(l =>
                lines.create({
                    discountGrantId: Number(saved.id),
                    variantId: Number(l.variantId),
                    approvedPrice: l.unitPrice,
                }),
            ),
        );
    }

    // A ladder is one rule per step; the returned one stands for the document.
    private async writeRules(
        txCtx: RequestContext,
        ruleErpId: string,
        payload: DiscountGrantPayload,
    ): Promise<DiscountRule> {
        const base = {
            priceTypeCode: payload.priceTypeCode,
            facetCode: payload.facetCode ?? null,
            facetValueCode: payload.facetValueCode ?? null,
            benefitType: benefitTypeOf(payload),
            fixedPrice: payload.fixedPrice ?? null,
            currencyCode: payload.currencyCode ?? null,
            productIds: payload.productIds?.length ? payload.productIds : null,
            validFrom: new Date(payload.validFrom),
            validTo: new Date(payload.validTo),
        };
        const mechanic = payload.gift ?? payload.bundle;
        if (mechanic) {
            const erpIds = await productErpIds(
                this.connection,
                txCtx,
                mechanicProductIds(mechanic),
            );
            const [root, ...rest] = quantityRules(ruleErpId, mechanic, erpIds);
            const saved = await this.rules.upsert(txCtx, {
                ...base,
                ...root,
                minWeightKg: null,
                minAmount: null,
            });
            for (const part of rest) {
                await this.rules.upsert(txCtx, {
                    ...base,
                    ...part,
                    minWeightKg: null,
                    minAmount: null,
                    parentRuleId: Number(saved.id),
                });
            }
            return saved;
        }
        if (!payload.ladder) {
            return this.rules.upsert(txCtx, {
                ...base,
                erpId: ruleErpId,
                percent: payload.percent,
                minWeightKg: payload.minWeightKg ?? null,
                minAmount: payload.minAmount ?? null,
            });
        }
        const [top, ...lower] = ladderRules(ruleErpId, payload.ladder);
        const root = await this.rules.upsert(txCtx, { ...base, ...top });
        for (const step of lower) {
            await this.rules.upsert(txCtx, { ...base, ...step, parentRuleId: Number(root.id) });
        }
        return root;
    }
}
