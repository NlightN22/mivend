// Skip reasons are stored as the server's English text; the known ones are shown translated.
const CODES: Record<string, string> = {
    'no unambiguous recipient counterparty of the bonus': 'recipientUnknown',
    'the recipient counterparty of the bonus has no contract with the organization of the settlement':
        'recipientWithoutContract',
    'the recipient counterparty has no contract in the currency of the settlement':
        'recipientContractCurrency',
};

export const outboxReason = (reason: string, t: (key: string) => string): string =>
    CODES[reason] ? t(`partnerRebate.outboxSkip.${CODES[reason]}`) : reason;
