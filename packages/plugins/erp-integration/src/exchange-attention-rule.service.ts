import { Injectable } from '@nestjs/common';
import { UserInputError } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { TransactionalConnection } from '@vendure/core';
import { findBounded } from 'shared';

import { ExchangeAttentionRuleRow } from './entities/exchange-attention-rule.entity';
import { ATTENTION_RULE_CODES, FALLBACK_ATTENTION_RULES } from './exchange-attention-rule';
import type { AttentionRuleCode, ExchangeAttentionRules } from './exchange-attention-rule';

const MAX_VALUE = 100_000;

@Injectable()
export class ExchangeAttentionRuleService {
    constructor(private readonly connection: TransactionalConnection) {}

    async list(ctx: RequestContext): Promise<ExchangeAttentionRuleRow[]> {
        const rows = await findBounded(
            this.connection.getRepository(ctx, ExchangeAttentionRuleRow),
        );
        return rows.sort((a, b) => a.code.localeCompare(b.code));
    }

    async rules(ctx: RequestContext): Promise<ExchangeAttentionRules> {
        const byCode = new Map((await this.list(ctx)).map(row => [row.code, row.value]));
        const pick = (code: AttentionRuleCode, fallback: number): number =>
            byCode.get(code) ?? fallback;
        const f = FALLBACK_ATTENTION_RULES;
        return {
            outbox: {
                pendingOlderThanMinutes: pick(
                    'outbox.pending-older-than-minutes',
                    f.outbox.pendingOlderThanMinutes,
                ),
                retriesAbove: pick('outbox.retries-above', f.outbox.retriesAbove),
            },
            inbox: {
                pendingOlderThanMinutes: pick(
                    'inbox.pending-older-than-minutes',
                    f.inbox.pendingOlderThanMinutes,
                ),
            },
            unsent: {
                failedOlderThanMinutes: pick(
                    'unsent.failed-older-than-minutes',
                    f.unsent.failedOlderThanMinutes,
                ),
                waitingOlderThanMinutes: pick(
                    'unsent.waiting-older-than-minutes',
                    f.unsent.waitingOlderThanMinutes,
                ),
            },
        };
    }

    async set(ctx: RequestContext, code: string, value: number): Promise<ExchangeAttentionRuleRow> {
        if (!(ATTENTION_RULE_CODES as readonly string[]).includes(code)) {
            throw new UserInputError(`Unknown exchange attention rule: ${code}`);
        }
        if (!Number.isInteger(value) || value < 1 || value > MAX_VALUE) {
            throw new UserInputError(`The value must be a whole number from 1 to ${MAX_VALUE}`);
        }
        const repo = this.connection.getRepository(ctx, ExchangeAttentionRuleRow);
        const row = (await repo.findOneBy({ code })) ?? repo.create({ code });
        if (row.updatedAt && row.value === value) return row;
        row.value = value;
        row.updatedAt = new Date();
        return repo.save(row);
    }
}
