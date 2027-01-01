import type { EquipmentBlock } from '@mivend/plugin-counterparty';

export interface EquipmentField {
    currency?: string;
    valueMinor?: number;
    writtenOffMinor?: number;
    remainingMinor?: number;
    shortfallMinor?: number;
    termEnd?: string;
}

const MAX_MINOR = 1_000_000_000_000_000n;
const CURRENCY = /^[A-Z]{3}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

type Minor = 'valueMinor' | 'writtenOffMinor' | 'remainingMinor' | 'shortfallMinor';
const MEMBERS: Minor[] = ['valueMinor', 'writtenOffMinor', 'remainingMinor', 'shortfallMinor'];

// A null shortfall on a readable block means the term has not ended, so it adds nothing.
function sum(blocks: EquipmentBlock[], key: Minor): number | undefined {
    let total = 0n;
    let seen = false;
    for (const b of blocks) {
        const raw = b[key];
        if (raw === null && key === 'shortfallMinor') continue;
        if (raw === null || !/^\d+$/.test(raw)) return undefined;
        total += BigInt(raw);
        seen = true;
    }
    if (!seen) return undefined;
    return total <= MAX_MINOR ? Number(total) : undefined;
}

// Work reads an absent currency as the request currency, so a block in another currency leaves the field out.
export function equipmentField(
    blocks: readonly EquipmentBlock[],
    requestCurrency: string,
): EquipmentField | undefined {
    const ok = blocks.filter(b => b.state === 'OK');
    if (ok.length === 0 || new Set(ok.map(b => b.currency)).size > 1) return undefined;
    const currency = ok[0].currency;
    if (currency && currency !== requestCurrency) return undefined;
    const ends = ok.map(b => b.validTo).filter((d): d is string => !!d && DATE.test(d));
    const field: EquipmentField = {
        ...(currency && CURRENCY.test(currency) && { currency }),
        ...(ends.length > 0 && { termEnd: ends.sort().at(-1) }),
    };
    for (const key of MEMBERS) {
        const total = sum(ok, key);
        if (total !== undefined) field[key] = total;
    }
    return Object.keys(field).length > 0 ? field : undefined;
}

// The field describes one contract: the block of the single contract the request changes, else none.
export function equipmentForContractLines(
    blocks: readonly EquipmentBlock[],
    lines: ReadonlyArray<{ level: string; contractId?: number | null }>,
): EquipmentBlock[] {
    const ids = new Set(
        lines.filter(l => l.level === 'contract' && l.contractId).map(l => String(l.contractId)),
    );
    const own = blocks.filter(b => ids.has(b.contractId));
    return own.length === 1 ? own : [];
}
