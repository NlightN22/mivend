import { baseToPacks, type SalesUnitView } from '../composables/useSalesUnit';
import { formatNumber } from '../i18n/format';
import { roundedPercent } from './benefitText';

export interface NextStepView {
    addQuantity: number;
    percent: number;
}

type Translate = (key: string, params: Record<string, unknown>) => string;

export function nextBenefitText(
    step: NextStepView,
    unit: SalesUnitView | null,
    t: Translate,
): string {
    const percent = roundedPercent(step.percent);
    if (!unit) return t('benefits.addPieces', { qty: formatNumber(step.addQuantity), percent });
    // Whole packs only: rounding up still reaches the threshold.
    const packs =
        Math.ceil(baseToPacks(step.addQuantity, unit) / unit.packStep - 1e-9) * unit.packStep;
    return t('benefits.addPacks', { qty: formatNumber(packs), unit: unit.name, percent });
}
