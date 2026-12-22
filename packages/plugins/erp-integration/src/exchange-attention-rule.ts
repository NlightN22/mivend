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

// A portal order that has no order.confirmed because its reservation failed or still waits for a manager.
export const UNSENT_ORDER_RULE = {
    failedOlderThanMinutes: 30,
    waitingOlderThanMinutes: 480,
} as const;
