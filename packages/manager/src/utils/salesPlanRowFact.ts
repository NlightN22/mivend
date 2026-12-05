// Lines of one customer and metric all carry the customer's whole fact: it counts once, against the row's summed plan.
export function customerRowFigures(
    amount: number | null,
    fact: number | null | undefined,
): { fact: number | null; gap: number | null } {
    if (fact === null || fact === undefined) return { fact: null, gap: null };
    return { fact, gap: amount === null ? null : fact - amount };
}
