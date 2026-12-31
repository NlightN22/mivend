import { UserInputError } from '@vendure/core';

export const EQUIPMENT_FIELDS = ['equipmentValueMinor', 'equipmentWriteOffPercent'] as const;

export interface ContractEquipmentInput {
    equipmentValueMinor?: string | null;
    equipmentWriteOffPercent?: string | null;
}

export interface ContractEquipmentValues {
    contractType: string;
    brandManufacturerId: string | null;
    equipmentValueMinor: string | null;
    equipmentWriteOffPercent: string | null;
}

// A blank value clears the field; undefined leaves it as it is.
export function normalizeEquipment(input: ContractEquipmentInput): ContractEquipmentInput {
    const out: ContractEquipmentInput = {};
    for (const key of EQUIPMENT_FIELDS) {
        const value = input[key];
        if (value === undefined) continue;
        const text = value === null ? '' : String(value).trim();
        out[key] = text === '' ? null : text;
        if (key === 'equipmentWriteOffPercent' && out[key] && /^\d{1,3}(\.\d{1,2})?$/.test(text))
            out[key] = Number(text).toFixed(2);
    }
    return out;
}

export function hasEquipment(
    values: Pick<ContractEquipmentValues, (typeof EQUIPMENT_FIELDS)[number]>,
) {
    return values.equipmentValueMinor !== null || values.equipmentWriteOffPercent !== null;
}

// The value, the percent and the brand come together, and only a non-credit contract type carries them.
export function assertValidEquipment(
    values: ContractEquipmentValues,
    nonCreditTypes: ReadonlySet<string>,
): void {
    const { equipmentValueMinor: value, equipmentWriteOffPercent: percent } = values;
    if (!hasEquipment(values)) return;
    if (!nonCreditTypes.has(values.contractType)) {
        throw new UserInputError('Equipment terms apply only to a contract of a non-credit type');
    }
    if (value === null || !/^[1-9]\d{0,14}$/.test(value)) {
        throw new UserInputError(
            'The equipment value is a whole number of minor units above zero, up to 15 digits',
        );
    }
    if (percent === null || !(/^\d{1,3}(\.\d{1,2})?$/.test(percent) && Number(percent) <= 100)) {
        throw new UserInputError(
            'The write-off share is a percent from 0 to 100 with up to two decimals',
        );
    }
    if (values.brandManufacturerId === null || values.brandManufacturerId.trim() === '') {
        throw new UserInputError('An equipment contract needs a brand');
    }
}
