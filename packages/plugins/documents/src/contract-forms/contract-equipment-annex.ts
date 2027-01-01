import { formatDocumentDate, type DocumentLanguage } from './contract-date-format';

export interface EquipmentAnnexSource {
    description: string;
    brandName: string | null;
    brandManufacturerId: string | null;
    valueMinor: string;
    writeOffPercent: string;
    validFrom: string | null;
    validTo: string | null;
    remainingMinor: string;
}

export function minorToDecimal(minor: string): string {
    const n = BigInt(minor);
    const abs = n < 0n ? -n : n;
    const whole = (abs / 100n).toString();
    const cents = (abs % 100n).toString().padStart(2, '0');
    return `${n < 0n ? '-' : ''}${whole}.${cents}`;
}

export function equipmentAnnexValues(
    e: EquipmentAnnexSource | null | undefined,
    lang: DocumentLanguage,
): Record<string, string | null> {
    return {
        equipmentDescription: e?.description ?? null,
        equipmentValue: e ? minorToDecimal(e.valueMinor) : null,
        brandName: e?.brandName ?? null,
        writeOffPercent: e?.writeOffPercent ?? null,
        termStart: formatDocumentDate(e?.validFrom, lang),
        termEnd: formatDocumentDate(e?.validTo, lang),
        shortfall: e ? minorToDecimal(e.remainingMinor) : null,
    };
}
