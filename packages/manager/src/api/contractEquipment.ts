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

export type EquipmentAnnexBlock = 'noEquipment' | 'noBrand' | 'noTerm' | null;

// The annex is issued from the equipment terms of the contract; the reason is a key of contracts.equipment.annex.block.
export function equipmentAnnexBlock(c: {
    equipmentValueMinor?: string | null;
    equipmentWriteOffPercent?: string | null;
    brandManufacturerId?: string | null;
    validTo?: string | null;
}): EquipmentAnnexBlock {
    if (!c.equipmentValueMinor || !c.equipmentWriteOffPercent) return 'noEquipment';
    if (!c.brandManufacturerId) return 'noBrand';
    return c.validTo ? null : 'noTerm';
}

export function settlementActNoteNeeded(termEnd: string | null, today: Date): boolean {
    if (!termEnd) return false;
    const [y, m, d] = termEnd.slice(0, 10).split('-').map(Number);
    const threshold = new Date(today.getFullYear(), today.getMonth() + 3, today.getDate());
    return new Date(y, m - 1, d) < threshold;
}

export type EquipmentDescriptionProblem = 'required' | 'tooLong' | null;

export function equipmentDescriptionProblem(text: string): EquipmentDescriptionProblem {
    const trimmed = text.trim();
    if (trimmed === '') return 'required';
    return trimmed.length > 4000 ? 'tooLong' : null;
}

export type CarryOverProblem = 'description' | 'brand' | 'percent' | 'term' | null;

export function carryOverProblem(c: {
    equipmentDescription: string;
    brandManufacturerId: string;
    writeOffPercent: string;
    termFrom: string;
    termTo: string;
}): CarryOverProblem {
    if (equipmentDescriptionProblem(c.equipmentDescription)) return 'description';
    if (!c.brandManufacturerId) return 'brand';
    const percent = c.writeOffPercent.trim();
    if (!WRITE_OFF_PERCENT.test(percent) || Number(percent) > 100) return 'percent';
    return c.termFrom && c.termTo && c.termFrom <= c.termTo ? null : 'term';
}

export type SettlementBlock = 'settled' | 'awaitingApproval' | 'termRunning' | null;

// The act closes an annex after its term; the reason is a key of contracts.equipment.settlement.block.
export function settlementBlock(
    annex: { settlement?: string | null; annexTermTo?: string | null },
    today: string,
    hasPendingAct = false,
): SettlementBlock {
    if (annex.settlement) return 'settled';
    if (hasPendingAct) return 'awaitingApproval';
    return annex.annexTermTo && annex.annexTermTo < today ? null : 'termRunning';
}
