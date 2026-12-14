import { UserInputError } from '@vendure/core';

// The approvals service routes by a percent: for a fixed price it is the largest discount from the named price list
// (negative when above the list), rounded up so a route is never picked by a smaller figure than the terms give.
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
    // The contract takes a percent from -100 to 100 except 0.
    if (best === 0) {
        throw new UserInputError('specialTerms.FIXED_PRICE_EQUALS_LIST');
    }
    if (best < -100) {
        throw new UserInputError('specialTerms.FIXED_PRICE_TOO_HIGH');
    }
    return best;
}
