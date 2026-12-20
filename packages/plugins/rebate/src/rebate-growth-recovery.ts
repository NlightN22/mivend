import { growthScale, type GrowthBaseFigure } from './rebate-growth';
import { accrualDelta, type Accrual, type RebateScaleStep } from './rebate-scale';

// What a settled growth interval is worth on its turnover without the returned goods, judged on the base fixed for it.
// A base that is not above zero cannot be judged, so the caller treats it as unknown.
export function growthDue(
    scale: RebateScaleStep[],
    figure: GrowthBaseFigure,
    turnoverWithoutReturns: number,
): Accrual | null {
    if (figure.effective <= 0) return null;
    return accrualDelta(
        growthScale(scale, figure.effective),
        turnoverWithoutReturns,
        0,
        null,
        'whole-turnover',
    );
}
