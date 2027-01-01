import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQueryBounded, withAggregateLock } from 'shared';

import { PartnerRefusalError } from '../partner-errors';
import { PartnerRiskRule } from './entities/partner-risk-rule.entity';
import { THRESHOLD_KEYS, thresholdsOrdered } from './risk-calculation';
import { DURATION_KEYS, durationLimits, type RiskRuleRow } from './risk-rules';

const RULE_CEILING = 50;
const MAX_VALUE = 100_000;
export const RULE_KEYS: readonly string[] = [
    ...Object.values(DURATION_KEYS),
    ...THRESHOLD_KEYS.map(([key]) => key),
];

@Injectable()
export class PartnerRiskRuleService {
    constructor(private readonly connection: TransactionalConnection) {}

    list(ctx: RequestContext): Promise<RiskRuleRow[]> {
        return ctxQueryBounded<RiskRuleRow>(
            this.connection,
            ctx,
            `SELECT "ruleKey", "value"::text AS "value" FROM "partner_risk_rule" ORDER BY "ruleKey"`,
            [],
            RULE_CEILING,
        );
    }

    async update(ctx: RequestContext, ruleKey: string, value: number): Promise<RiskRuleRow> {
        if (!RULE_KEYS.includes(ruleKey)) throw new PartnerRefusalError('riskRuleUnknown');
        const whole = ruleKey.startsWith('duration.');
        if (
            !Number.isFinite(value) ||
            value <= 0 ||
            value > MAX_VALUE ||
            (whole && !Number.isInteger(value))
        ) {
            throw new PartnerRefusalError('riskRuleInvalid');
        }
        return withAggregateLock(this.connection, ctx, 'partner-risk-rules', async txCtx => {
            const repo = this.connection.getRepository(txCtx, PartnerRiskRule);
            const row = await repo.findOne({ where: { ruleKey } });
            if (row) await repo.update({ id: row.id }, { value: String(value) });
            else await repo.save(new PartnerRiskRule({ ruleKey, value: String(value) }));
            const rows = await this.list(txCtx);
            if (Object.values(DURATION_KEYS).every(key => rows.some(r => r.ruleKey === key))) {
                try {
                    durationLimits(rows);
                } catch {
                    throw new PartnerRefusalError('riskRuleInvalid');
                }
            }
            if (!thresholdsOrdered(rows)) throw new PartnerRefusalError('riskRuleInvalid');
            return { ruleKey, value: String(value) };
        });
    }
}
