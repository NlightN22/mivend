import { adminApi } from './client';
import {
    ExchangeAttentionRulesDocument,
    SetExchangeAttentionRuleDocument,
    type ExchangeAttentionRulesQuery,
} from './generated/graphql';

export type AttentionRule = ExchangeAttentionRulesQuery['exchangeAttentionRules'][number];

export async function fetchAttentionRules(): Promise<AttentionRule[]> {
    return (await adminApi(ExchangeAttentionRulesDocument)).exchangeAttentionRules;
}

export async function saveAttentionRule(code: string, value: number): Promise<AttentionRule> {
    return (await adminApi(SetExchangeAttentionRuleDocument, { code, value }))
        .setExchangeAttentionRule;
}
