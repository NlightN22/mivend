interface TotalLine {
    parentLineId: number | null;
    kind: string;
    subjectId: string;
    amount: number | string;
}

// A part goes up with a total: some KPI of the anchor's own line has an amount above zero.
export function partHasTotal(lines: readonly TotalLine[], anchor: TotalLine): boolean {
    return lines.some(
        line =>
            line.kind === anchor.kind &&
            line.subjectId === anchor.subjectId &&
            line.parentLineId === anchor.parentLineId &&
            Number(line.amount) > 0,
    );
}
