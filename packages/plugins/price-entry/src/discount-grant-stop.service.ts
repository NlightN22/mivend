import { Injectable } from '@nestjs/common';
import type { ID } from '@vendure/common/lib/shared-types';
import {
    EntityNotFoundError,
    RequestContext,
    TransactionalConnection,
    UserInputError,
} from '@vendure/core';
import { AccessScopeService } from '@mivend/plugin-access-control';
import { MAX_LADDER_STEPS } from '@mivend/plugin-rebate';

import { DiscountGrant } from './discount-grant.entity';
import { DiscountGrantApplyService } from './discount-grant-apply.service';
import { DiscountRegistryEntry } from './discount-registry-entry.entity';
import { DiscountRegistryService } from './discount-registry.service';
import { DiscountRule } from './discount-rule.entity';
import { assertNamedParties } from './grant-party-check';

const MAX_STOP_REASON = 500;

// Ends an approved grant now. The rule and the grant take the new end, so every price and floor read honours it;
// the registry row keeps the approved period and records the stop.
@Injectable()
export class DiscountGrantStopService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly accessScope: AccessScopeService,
        private readonly registry: DiscountRegistryService,
        private readonly grants: DiscountGrantApplyService,
    ) {}

    async stop(
        ctx: RequestContext,
        entryId: ID,
        reason: string,
        allowedPriceTypeCodes: string[],
    ): Promise<DiscountRegistryEntry> {
        const stopReason = reason.trim();
        if (!stopReason || stopReason.length > MAX_STOP_REASON) {
            throw new UserInputError(
                `A reason of at most ${MAX_STOP_REASON} characters is required`,
            );
        }
        const found = await this.registry.findVisibleById(ctx, entryId, allowedPriceTypeCodes);
        if (!found) throw new EntityNotFoundError('DiscountRegistryEntry', entryId);
        await assertNamedParties(
            this.connection,
            this.accessScope,
            ctx,
            found.counterpartyIds ?? [],
        );
        if (!found.grantRequestId) {
            throw new UserInputError(
                'This discount was loaded from outside the portal; end it where it comes from',
            );
        }
        const actor = await this.accessScope.getActorAdministrator(ctx);
        return this.grants.withRequestLock(ctx, Number(found.grantRequestId), async txCtx => {
            const entries = this.connection.getRepository(txCtx, DiscountRegistryEntry);
            const entry = await entries.findOneOrFail({
                where: { id: found.id as number },
                lock: { mode: 'pessimistic_write' },
            });
            if (entry.stoppedAt) return entry;
            const now = new Date();
            if (entry.status !== 'materialized' || !entry.discountRuleId) {
                throw new UserInputError('Only approved terms can be stopped');
            }
            if (entry.validTo && entry.validTo < now) {
                throw new UserInputError('The terms have already ended');
            }
            await this.endOperative(txCtx, entry.discountRuleId, now);
            entry.stoppedAt = now;
            entry.stopReason = stopReason;
            entry.stoppedByName = actor?.name ?? null;
            return entries.save(entry);
        });
    }

    // Saved through the repositories so the change journal records both.
    private async endOperative(txCtx: RequestContext, ruleId: string, now: Date): Promise<void> {
        const rules = this.connection.getRepository(txCtx, DiscountRule);
        const rule = await rules.findOneOrFail({
            where: { id: Number(ruleId) },
            lock: { mode: 'pessimistic_write' },
        });
        const lowerSteps = await rules.find({
            where: { parentRuleId: Number(ruleId) },
            lock: { mode: 'pessimistic_write' },
            take: MAX_LADDER_STEPS,
        });
        for (const each of [rule, ...lowerSteps]) {
            each.validTo = now;
            await rules.save(each);
        }
        const grants = this.connection.getRepository(txCtx, DiscountGrant);
        const grant = await grants.findOne({
            where: { discountRuleId: ruleId },
            lock: { mode: 'pessimistic_write' },
        });
        if (!grant) return;
        grant.validTo = now;
        await grants.save(grant);
    }
}
