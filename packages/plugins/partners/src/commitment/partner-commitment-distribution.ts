import { sumDecimals } from '@mivend/plugin-counterparty';

export interface Share {
    target: string;
    // False for a part that no longer counts: a terminated contract or a counterparty that left.
    counted: boolean;
}

export interface Coverage {
    distributed: string;
    undistributed: string;
    surplus: string;
}

const scaled = (value: string): bigint => {
    const [whole, fraction = ''] = value.split('.');
    return BigInt(whole + fraction.padEnd(3, '0').slice(0, 3));
};
const plain = (value: bigint): string => {
    const digits = value.toString().padStart(4, '0');
    return `${digits.slice(0, -3)}.${digits.slice(-3)}`;
};

// Children may exceed the parent (surplus, a warning) but never fall short of it (undistributed).
export function coverage(target: string, children: readonly Share[]): Coverage {
    const distributed = sumDecimals(children.filter(c => c.counted).map(c => c.target));
    const gap = scaled(target) - scaled(distributed);
    return {
        distributed,
        undistributed: plain(gap > 0n ? gap : 0n),
        surplus: plain(gap < 0n ? -gap : 0n),
    };
}

export interface TreeShare extends Share {
    contracts: readonly Share[];
}

// True when the partner target or any counterparty target is not fully covered by the level below.
export function isUnderDistributed(target: string, parts: readonly TreeShare[]): boolean {
    const short = (goal: string, children: readonly Share[]): boolean =>
        scaled(coverage(goal, children).undistributed) > 0n;
    return (
        short(target, parts) ||
        parts.some(part => part.counted && short(part.target, part.contracts))
    );
}
