export interface EquipmentFigures {
    valueMinor: number;
    percent: string;
    turnoverMinor: number;
    validTo: string;
    today: string;
}

export interface EquipmentWriteOff {
    writtenOffMinor: number;
    remainingMinor: number;
    termEnded: boolean;
    shortfallMinor: number | null;
}

// The share of the brand turnover in whole minor units, rounded down and never above the value; shortfall exists once the term ended.
export function equipmentWriteOff(f: EquipmentFigures): EquipmentWriteOff {
    const basisPoints = Math.round(Number(f.percent) * 100);
    const share = Math.floor((Math.max(0, f.turnoverMinor) * basisPoints) / 10_000);
    const writtenOffMinor = Math.min(f.valueMinor, share);
    const remainingMinor = f.valueMinor - writtenOffMinor;
    const termEnded = f.validTo < f.today;
    return {
        writtenOffMinor,
        remainingMinor,
        termEnded,
        shortfallMinor: termEnded && remainingMinor > 0 ? remainingMinor : null,
    };
}
