// The rule codes and the values the migration seeds; the thresholds themselves live in exchange_attention_rule rows (#525).
export const ATTENTION_RULE_CODES = [
    'outbox.pending-older-than-minutes',
    'outbox.retries-above',
    'inbox.pending-older-than-minutes',
    'unsent.failed-older-than-minutes',
    'unsent.waiting-older-than-minutes',
] as const;

export type AttentionRuleCode = (typeof ATTENTION_RULE_CODES)[number];

export interface ExchangeAttentionRules {
    outbox: { pendingOlderThanMinutes: number; retriesAbove: number };
    inbox: { pendingOlderThanMinutes: number };
    unsent: { failedOlderThanMinutes: number; waitingOlderThanMinutes: number };
}

// Used only while a row is missing, so a health read never fails on it.
export const FALLBACK_ATTENTION_RULES: ExchangeAttentionRules = {
    outbox: { pendingOlderThanMinutes: 30, retriesAbove: 5 },
    inbox: { pendingOlderThanMinutes: 30 },
    unsent: { failedOlderThanMinutes: 30, waitingOlderThanMinutes: 480 },
};
