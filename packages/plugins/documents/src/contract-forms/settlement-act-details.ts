import type { TemplateLanguage } from '../templates/template-language';

export interface CarryOverInput {
    equipmentDescription: string;
    brandManufacturerId: string;
    writeOffPercent: string;
    termFrom: string;
    termTo: string;
}

export interface ReservedAnnex extends CarryOverInput {
    language: TemplateLanguage;
    uuid: string;
    number: string;
}

// What the approval request and the later settlement need, frozen when the act is issued.
export interface SettlementActDetails {
    annexNumber: string;
    currency: string;
    amountMinor: string;
    equipment: {
        valueMinor: string;
        writtenOffMinor: string;
        remainingMinor: string;
        termEnd: string;
    };
    carryOverCount: number | null;
    carryOver: ReservedAnnex | null;
}
