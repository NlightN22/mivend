export type ExchangeState = 'notSent' | 'blocked' | 'sent' | 'accepted' | 'posted' | 'rejected';
export type AnomalyKind =
    | 'unanswered'
    | 'rejected'
    | 'versionMismatch'
    | 'amountChanged'
    | 'duplicate';

export const UNANSWERED_DAYS_DEFAULT = 14;
const DAY_MS = 86_400_000;

export interface SettlementFacts {
    uuid: string;
    number: string;
    kind: 'regular' | 'recovery';
    transferStatus: string;
    note: string | null;
    currency: string;
    amount: number;
    periodTo: string;
    partnerId: string | null;
    partnerName: string | null;
    recipientLeft: boolean;
    outboxStatus: 'pending' | 'published' | 'failed' | null;
    sentAt: Date | null;
    sentVersion: number | null;
    sentAmount: number | null;
    sentAmountVariants: number;
    answeredVersion: number | null;
}

export interface Anomaly {
    kind: AnomalyKind;
    detail: string | null;
}

export interface SummaryGroup {
    period: string;
    kind: 'regular' | 'recovery';
    currency: string;
    state: ExchangeState;
    count: number;
    amount: number;
    oldestSentAt: Date | null;
}

const ANSWERS: ReadonlySet<string> = new Set(['accepted', 'posted', 'rejected']);
const published = (f: SettlementFacts): boolean => f.outboxStatus === 'published';

// Never decides anything: a settlement is "sent" until the ERP answers, and no flow waits for the answer.
export function stateOf(f: SettlementFacts): ExchangeState {
    if (ANSWERS.has(f.transferStatus)) return f.transferStatus as ExchangeState;
    if (published(f)) return 'sent';
    return f.recipientLeft ? 'blocked' : 'notSent';
}

export function ageDays(since: Date, now: Date): number {
    return Math.floor((now.getTime() - since.getTime()) / DAY_MS);
}

export function anomaliesOf(f: SettlementFacts, now: Date, unansweredDays: number): Anomaly[] {
    const found: Anomaly[] = [];
    const state = stateOf(f);
    if (state === 'sent' && f.sentAt && ageDays(f.sentAt, now) >= unansweredDays) {
        found.push({ kind: 'unanswered', detail: String(ageDays(f.sentAt, now)) });
    }
    if (state === 'rejected') found.push({ kind: 'rejected', detail: f.note });
    if (
        f.answeredVersion !== null &&
        f.sentVersion !== null &&
        f.answeredVersion !== f.sentVersion
    ) {
        found.push({ kind: 'versionMismatch', detail: `${f.answeredVersion}/${f.sentVersion}` });
    }
    if (f.sentAmount !== null && f.sentAmount !== f.amount) {
        found.push({ kind: 'amountChanged', detail: `${f.sentAmount}/${f.amount}` });
    }
    if (f.sentAmountVariants > 1) {
        found.push({ kind: 'duplicate', detail: String(f.sentAmountVariants) });
    }
    return found;
}

export function summarize(facts: SettlementFacts[]): SummaryGroup[] {
    const groups = new Map<string, SummaryGroup>();
    for (const f of facts) {
        const state = stateOf(f);
        const period = f.periodTo.slice(0, 7);
        const key = [period, f.kind, f.currency, state].join('|');
        const group = groups.get(key) ?? {
            period,
            kind: f.kind,
            currency: f.currency,
            state,
            count: 0,
            amount: 0,
            oldestSentAt: null,
        };
        group.count += 1;
        group.amount += f.amount;
        if (state === 'sent' && f.sentAt && (!group.oldestSentAt || f.sentAt < group.oldestSentAt))
            group.oldestSentAt = f.sentAt;
        groups.set(key, group);
    }
    return [...groups.values()].sort(
        (a, b) =>
            b.period.localeCompare(a.period) ||
            a.kind.localeCompare(b.kind) ||
            a.currency.localeCompare(b.currency) ||
            a.state.localeCompare(b.state),
    );
}

export function oldestUnansweredDays(facts: SettlementFacts[], now: Date): number | null {
    let oldest: Date | null = null;
    for (const f of facts) {
        if (stateOf(f) === 'sent' && f.sentAt && (!oldest || f.sentAt < oldest)) oldest = f.sentAt;
    }
    return oldest ? ageDays(oldest, now) : null;
}
