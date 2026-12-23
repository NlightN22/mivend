interface UnitFields {
    unitWeightKg?: number | null;
    unitRatioToBase?: number | null;
}

// A line counts base units (pieces); the ERP weight is that of the sales unit, which holds `unitRatioToBase` pieces (docs/order-flow.md). No ratio or weight: no known weight, never a guess.
export function pieceWeightKg(fields: UnitFields | null | undefined): number {
    const weight = fields?.unitWeightKg;
    const ratio = fields?.unitRatioToBase;
    if (weight == null || !(weight > 0) || ratio == null || !(ratio > 0)) return 0;
    return weight / ratio;
}
