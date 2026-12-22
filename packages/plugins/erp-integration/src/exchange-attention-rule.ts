// Rows of the rule that makes a stuck exchange row visible; kept in code like the other policy rows (#463).
export interface ExchangeAttentionRule {
    // A pending row older than this is stuck.
    pendingOlderThanMinutes: number;
    // A pending row retried more often than this is stuck.
    retriesAbove: number;
}

export const OUTBOX_ATTENTION_RULE: ExchangeAttentionRule = {
    pendingOlderThanMinutes: 30,
    retriesAbove: 5,
};

export const INBOX_ATTENTION_RULE: Pick<ExchangeAttentionRule, 'pendingOlderThanMinutes'> = {
    pendingOlderThanMinutes: 30,
};
