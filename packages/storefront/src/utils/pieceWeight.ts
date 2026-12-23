interface UnitFields {
    unitWeightKg?: number | null;
    unitRatioToBase?: number | null;
}

// Lines count base units (pieces); the ERP weight is that of the sales unit holding `unitRatioToBase` pieces. Null when unknown.
export function pieceWeightKg(fields: UnitFields | null | undefined): number | null {
    const weight = fields?.unitWeightKg;
    const ratio = fields?.unitRatioToBase;
    if (weight == null || !(weight > 0) || ratio == null || !(ratio > 0)) return null;
    return weight / ratio;
}
