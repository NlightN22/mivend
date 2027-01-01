// Each skip text is produced from its code, so the code stored text can be mapped back once on the server.
export const REBATE_SKIP_TEXT = {
    settlementMissing: (uuid: string): string => `no rebate settlement ${uuid}`,
    noPartnerCounterparty: 'the partner had no counterparty in the period',
    recipientUnknown: 'no unambiguous recipient counterparty of the bonus',
    noOrganization: 'no organization in the contracts of the partner',
    noLines: 'the settlement has no lines',
    lineUnassigned:
        'a line of the settlement cannot be assigned to one organization of its contracts',
    noAmountToPay: 'no organization has an amount to pay',
    recipientContractCurrency:
        'the recipient counterparty has no contract in the currency of the settlement',
    recipientWithoutContract:
        'the recipient counterparty of the bonus has no contract with the organization of the settlement',
} as const;

export type RebateSkipCode = keyof typeof REBATE_SKIP_TEXT;

const NO_SETTLEMENT = /^no rebate settlement [0-9a-f-]{36}$/;

const CODE_BY_TEXT = new Map<string, RebateSkipCode>(
    (Object.keys(REBATE_SKIP_TEXT) as RebateSkipCode[]).flatMap(code => {
        const text = REBATE_SKIP_TEXT[code];
        return typeof text === 'string' ? [[text, code] as [string, RebateSkipCode]] : [];
    }),
);

export function rebateSkipCode(text: string): RebateSkipCode | null {
    return NO_SETTLEMENT.test(text) ? 'settlementMissing' : (CODE_BY_TEXT.get(text) ?? null);
}
