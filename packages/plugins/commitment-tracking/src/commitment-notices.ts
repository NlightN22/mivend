export const COMMITMENT_NOTIFICATION_TYPES = {
    managerShortfall: 'contract-commitment-shortfall',
    clientShortfall: 'contract-commitment-shortfall-client',
    managerDecision: 'contract-commitment-unreachable',
    // No longer emitted: the manager warning is a Work task (#546); stored notices stay registered.
    managerForecast: 'contract-commitment-forecast',
    clientForecast: 'contract-commitment-forecast-client',
} as const;

export const loggerCtx = 'CommitmentTracking';

const clean = (text: string): string => text.replace(/[|\n]/g, ' ').trim().slice(0, 200);

// Language-neutral `<commitment number>|<percent of plan to date>|<counterparty name>`; the portals word it in ru/en.
export function noticeMessage(number: string, ratio: number, counterpartyName: string): string {
    return `${clean(number)}|${Math.round(ratio * 100)}|${clean(counterpartyName)}`;
}

// `<commitment number>|<forecast percent of the target>|<counterparty name>|<end date>`.
export function forecastMessage(
    number: string,
    ratio: number,
    counterpartyName: string,
    endDate: string,
): string {
    return `${noticeMessage(number, ratio, counterpartyName)}|${endDate}`;
}
