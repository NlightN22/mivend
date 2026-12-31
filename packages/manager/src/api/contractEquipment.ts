import { adminApi } from './client';
import {
    ContractEquipmentBlockDocument,
    PartnerEquipmentBlocksDocument,
    type ContractEquipmentBlockQuery,
} from './generated/graphql';

export type EquipmentBlockView = NonNullable<ContractEquipmentBlockQuery['contractEquipmentBlock']>;

export const WRITE_OFF_PERCENT = /^\d{1,3}(\.\d{1,2})?$/;

// Money is shown in major units; the server keeps whole minor units.
export function minorOf(text: string): string | null {
    const value = text.trim().replace(',', '.');
    return /^\d+(\.\d{1,2})?$/.test(value) ? String(Math.round(Number(value) * 100)) : null;
}

export function majorOf(minor: string | null): string {
    return minor === null ? '' : (Number(minor) / 100).toFixed(2);
}

export type EquipmentProblem = 'valueInvalid' | 'percentInvalid' | 'brandRequired' | null;

export function equipmentProblem(f: {
    equipmentValue: string;
    equipmentWriteOffPercent: string;
    brandManufacturerId: string;
}): EquipmentProblem {
    if (f.equipmentValue === '' && f.equipmentWriteOffPercent === '') return null;
    const minor = minorOf(f.equipmentValue);
    if (minor === null || Number(minor) <= 0) return 'valueInvalid';
    const percent = f.equipmentWriteOffPercent.trim();
    if (!WRITE_OFF_PERCENT.test(percent) || Number(percent) > 100) return 'percentInvalid';
    return f.brandManufacturerId ? null : 'brandRequired';
}

export async function fetchContractEquipmentBlock(
    contractId: string,
): Promise<EquipmentBlockView | null> {
    return (await adminApi(ContractEquipmentBlockDocument, { contractId })).contractEquipmentBlock;
}

export async function fetchPartnerEquipmentBlocks(
    partnerId: string,
): Promise<EquipmentBlockView[]> {
    return (await adminApi(PartnerEquipmentBlocksDocument, { partnerId })).partnerEquipmentBlocks;
}
