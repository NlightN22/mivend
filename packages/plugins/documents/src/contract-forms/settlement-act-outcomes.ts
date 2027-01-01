import type { DocumentLanguage } from './contract-date-format';

export const SETTLEMENT_OUTCOMES = ['write_off', 'carry_over', 'return'] as const;
export type SettlementOutcomeCode = (typeof SETTLEMENT_OUTCOMES)[number];

export function isSettlementOutcome(value: string): value is SettlementOutcomeCode {
    return (SETTLEMENT_OUTCOMES as readonly string[]).includes(value);
}

export interface OutcomeParams {
    shortfall: string;
    currency: string;
    annexNumber: string;
    newAnnexNumber: string;
    newAnnexDate: string;
    returnedEquipment: string;
}

// The sentence of the chosen outcome printed in the act; the frame around it is the template body.
const OUTCOME_TEXT: Record<SettlementOutcomeCode, Record<DocumentLanguage, string>> = {
    write_off: {
        ru: 'Недопогашенная часть в размере {shortfall} {currency} списывается; Поставщик не имеет к Покупателю требований в этой части.',
        en: 'The unrepaid part of {shortfall} {currency} is written off; the Supplier has no claim against the Buyer for it.',
    },
    carry_over: {
        ru: 'Недопогашенная часть в размере {shortfall} {currency} переносится в Приложение № {newAnnexNumber} от {newAnnexDate} к Договору, стоимость оборудования по которому равна недопогашенной части и которое содержит ссылку на Приложение № {annexNumber}.',
        en: 'The unrepaid part of {shortfall} {currency} is carried into Annex No. {newAnnexNumber} dated {newAnnexDate} to the Contract, whose equipment value equals the unrepaid part and which refers to Annex No. {annexNumber}.',
    },
    return: {
        ru: 'Покупатель возвращает, а Поставщик принимает следующее оборудование: {returnedEquipment}. Недопогашенная часть в размере {shortfall} {currency} считается урегулированной возвратом.',
        en: 'The Buyer returns and the Supplier accepts the following equipment: {returnedEquipment}. The unrepaid part of {shortfall} {currency} is treated as settled by the return.',
    },
};

export function outcomeText(
    outcome: SettlementOutcomeCode,
    lang: DocumentLanguage,
    params: OutcomeParams,
): string {
    return OUTCOME_TEXT[outcome][lang].replace(
        /\{(\w+)\}/g,
        (_m, key: string) => params[key as keyof OutcomeParams] ?? '',
    );
}
