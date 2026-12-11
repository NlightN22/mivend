export const COMMITMENT_NOTIFICATION_TYPES = {
    managerShortfall: 'contract-commitment-shortfall',
    clientShortfall: 'contract-commitment-shortfall-client',
    managerDecision: 'contract-commitment-unreachable',
} as const;

export const loggerCtx = 'CommitmentTracking';

const clean = (text: string): string => text.replace(/[|\n]/g, ' ').trim().slice(0, 200);

// Language-neutral `<commitment number>|<percent of plan to date>|<counterparty name>`; the portals word it in ru/en.
export function noticeMessage(number: string, ratio: number, counterpartyName: string): string {
    return `${clean(number)}|${Math.round(ratio * 100)}|${clean(counterpartyName)}`;
}
