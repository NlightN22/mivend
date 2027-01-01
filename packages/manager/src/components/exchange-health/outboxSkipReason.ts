// Skip reasons are stored as the server's English text; the known ones are shown translated.
const CODES: Record<string, string> = {
    'no unambiguous recipient counterparty of the bonus': 'recipientUnknown',
    'the recipient counterparty of the bonus has no contract with the organization of the settlement':
        'recipientWithoutContract',
    'the recipient counterparty has no contract in the currency of the settlement':
        'recipientContractCurrency',
    'no organization in the contracts of the partner': 'noOrganization',
    'the settlement has no lines': 'noLines',
    'no organization has an amount to pay': 'noAmountToPay',
    'the partner had no counterparty in the period': 'noPartnerCounterparty',
    'a line of the settlement cannot be assigned to one organization of its contracts':
        'lineUnassigned',
};
const NO_SETTLEMENT = /^no rebate settlement [0-9a-f-]{36}$/;

export const outboxReason = (reason: string, t: (key: string) => string): string => {
    const code = NO_SETTLEMENT.test(reason) ? 'settlementMissing' : CODES[reason];
    return code ? t(`partnerRebate.outboxSkip.${code}`) : reason;
};

export const OUTBOX_SKIP_CODES = [
    'settlementMissing',
    'noPartnerCounterparty',
    'recipientUnknown',
    'noOrganization',
    'noLines',
    'lineUnassigned',
    'noAmountToPay',
    'recipientContractCurrency',
    'recipientWithoutContract',
];

export const outboxSkipLabel = (
    skip: { code?: string | null; text: string },
    t: (key: string) => string,
): string =>
    skip.code && OUTBOX_SKIP_CODES.includes(skip.code)
        ? t(`partnerRebate.outboxSkip.${skip.code}`)
        : skip.text;
