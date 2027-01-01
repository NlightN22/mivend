import { formatDocumentDate, type DocumentLanguage } from './contract-date-format';
import { minorToDecimal } from './contract-equipment-annex';
import { outcomeText, type SettlementOutcomeCode } from './settlement-act-outcomes';

export interface SettlementActSource {
    annexNumber: string;
    annexDate: string;
    termEnd: string | null;
    valueMinor: string;
    shortfallMinor: string;
    currency: string | null;
    outcome: SettlementOutcomeCode;
    returnedEquipment: string | null;
    newAnnex: { number: string; date: string } | null;
}

export function settlementActValues(
    s: SettlementActSource | null | undefined,
    lang: DocumentLanguage,
): Record<string, string | null> {
    if (!s) {
        return {
            annexNumber: null,
            annexDate: null,
            termEnd: null,
            equipmentValue: null,
            repaid: null,
            shortfall: null,
            outcomeText: null,
        };
    }
    const shortfall = minorToDecimal(s.shortfallMinor);
    return {
        annexNumber: s.annexNumber,
        annexDate: formatDocumentDate(s.annexDate, lang),
        termEnd: formatDocumentDate(s.termEnd, lang),
        equipmentValue: minorToDecimal(s.valueMinor),
        repaid: minorToDecimal(String(BigInt(s.valueMinor) - BigInt(s.shortfallMinor))),
        shortfall,
        outcomeText: outcomeText(s.outcome, lang, {
            shortfall,
            currency: s.currency ?? '',
            annexNumber: s.annexNumber,
            newAnnexNumber: s.newAnnex?.number ?? '',
            newAnnexDate: formatDocumentDate(s.newAnnex?.date, lang) ?? '',
            returnedEquipment: s.returnedEquipment ?? '',
        }),
    };
}
