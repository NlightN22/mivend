import { UserInputError } from '@vendure/core';

// The approvals service routes by a percent: for a fixed price it is the largest discount from the named price list,
// rounded up so a route is never picked by a smaller figure than the terms give.
export function fixedPriceApprovalPercent(
    fixedPrice: number,
    listPrices: Iterable<number>,
): number {
    let best: number | null = null;
    for (const list of listPrices) {
        if (list <= 0) continue;
        const percent = Math.ceil(((list - fixedPrice) * 10_000) / list) / 100;
        if (best === null || percent > best) best = percent;
    }
    if (best === null) {
        throw new UserInputError('None of the chosen products has a price in the price list');
    }
    if (best <= 0) {
        throw new UserInputError('The fixed price is not below the price list for any product');
    }
    return best;
}
