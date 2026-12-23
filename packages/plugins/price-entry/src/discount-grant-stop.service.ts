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

import { In } from 'typeorm';

import { DiscountGrant } from './discount-grant.entity';
import { DiscountGrantApplyService } from './discount-grant-apply.service';
import { DiscountRegistryEntry } from './discount-registry-entry.entity';
import { DiscountRegistryService } from './discount-registry.service';
import { DiscountRule } from './discount-rule.entity';
import { assertNamedParties } from './grant-party-check';
import { documentRuleErpId } from './ladder-rules';

const MAX_STOP_REASON = 500;

const MAX_PRICE_TYPES = 50;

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

    // Saved through the repositories so the change journal records both. Ends every price type's rule set of the document and its grants.
    private async endOperative(txCtx: RequestContext, ruleId: string, now: Date): Promise<void> {
        const rules = this.connection.getRepository(txCtx, DiscountRule);
        const rule = await rules.findOneOrFail({
            where: { id: Number(ruleId) },
            lock: { mode: 'pessimistic_write' },
        });
        const document = documentRuleErpId(rule.erpId);
        const escaped = document.replace(/[\\%_]/g, c => `\\${c}`);
        const all = await rules
            .createQueryBuilder('r')
            .setLock('pessimistic_write')
            .where('r.erpId = :document OR r.erpId LIKE :typed', {
                document,
                typed: `${escaped}:%`,
            })
            .orWhere('r.parentRuleId = :root', { root: Number(ruleId) })
            .take(MAX_LADDER_STEPS * MAX_PRICE_TYPES)
            .getMany();
        for (const each of new Map([rule, ...all].map(r => [r.id, r])).values()) {
            each.validTo = now;
            await rules.save(each);
        }
        const grants = this.connection.getRepository(txCtx, DiscountGrant);
        const own = await grants.find({
            where: { discountRuleId: In(all.map(r => String(r.id)).concat(ruleId)) },
            lock: { mode: 'pessimistic_write' },
            take: MAX_PRICE_TYPES,
        });
        for (const grant of own) {
            grant.validTo = now;
            await grants.save(grant);
        }
    }
}
