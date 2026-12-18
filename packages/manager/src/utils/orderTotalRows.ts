import { tr } from './lazyLabels';
import type { DocTotalRow } from '@mivend/ui-kit';
import type { OrderDetail } from '../api/orderDetail';
import {
    formatVolumeM3,
    formatWeightKg,
    packagingGaps,
    useOrderPackaging,
} from '../composables/useOrderPackaging';
import { totalDiscountMinor } from './orderTotals';
import type { PriceSummary } from './orderPriceSummary';
import { WATERFALL_STEPS, type TraceStep } from './priceTraceView';

const STEP_LABEL: Record<TraceStep, string> = {
    'special-terms': 'orderPriceSummary.specialTerms',
    marketing: 'orderPriceSummary.promotion',
    operative: 'orderPriceSummary.operative',
};

export interface PriceSteps {
    summary: PriceSummary;
    sources: Partial<Record<TraceStep, string>>;
}

// Price before benefits and the non-zero steps; empty when the sums are unknown.
function stepRows(steps: PriceSteps | null, money: (minor: number) => string): DocTotalRow[] {
    const before = steps?.summary.before ?? null;
    if (!steps || before === null) return [];
    const rows: DocTotalRow[] = [
        { key: 'before', label: tr('orderPriceSummary.before'), value: money(before) },
    ];
    for (const step of WATERFALL_STEPS) {
        const benefit = steps.summary.benefits[step];
        if (!benefit) continue;
        const note = benefit < 0 ? tr('orderPriceSummary.markup') : steps.sources[step];
        rows.push({ key: step, label: tr(STEP_LABEL[step]), value: money(-benefit), note });
    }
    // With nothing taken off, the price before benefits would only repeat the goods sum.
    return rows.length > 1 ? rows : [];
}

function withoutData(count: number): string | undefined {
    return count ? tr('orderLines.totals.positionsWithoutData', { n: count }, count) : undefined;
}

export function orderTotalRows(
    order: OrderDetail,
    retroTotal: number | null,
    money: (minor: number) => string,
    serverFor?: (line: OrderDetail['lines'][number]) => { percent: number | null } | null,
    steps: PriceSteps | null = null,
): DocTotalRow[] {
    const packaging = useOrderPackaging(order.lines);
    const gaps = packagingGaps(order.lines);
    const discount = totalDiscountMinor(order.lines, serverFor);
    const paid = order.customFields.erpPaidAmount;
    const rows: DocTotalRow[] = [
        {
            key: 'positions',
            label: tr('orderLines.totals.positions'),
            value: String(order.lines.length),
        },
        {
            key: 'weight',
            label: tr('orderLines.totals.weightTotal'),
            value: formatWeightKg(packaging.totalWeightKg),
            note: withoutData(gaps.weight),
        },
        {
            key: 'volume',
            label: tr('orderLines.totals.volumeTotal'),
            value: formatVolumeM3(packaging.totalVolumeM3),
            note: withoutData(gaps.volume),
        },
    ];
    const priced = stepRows(steps, money);
    rows.push(...priced, {
        key: 'subtotal',
        label: tr('orderLines.totals.subtotal'),
        value: money(order.subTotalWithTax),
    });
    // The steps already say what was taken off; the discount sum would repeat them.
    if (!priced.length)
        rows.push({
            key: 'discount',
            label: tr('orderLines.totals.discountTotal'),
            value: money(discount),
        });
    if (retroTotal !== null)
        rows.push({
            key: 'retro',
            label: tr('orderLines.totals.retroTotal'),
            value: money(retroTotal),
        });
    rows.push({
        key: 'delivery',
        label: tr('orderLines.totals.delivery'),
        value: money(order.shippingWithTax),
    });
    if (paid != null)
        rows.push({
            key: 'paid',
            label: tr('orderLines.totals.paid'),
            value: money(paid),
            note: tr('orderLines.totals.atLeast'),
        });
    rows.push({
        key: 'total',
        label: tr('orderLines.totals.total'),
        value: money(order.totalWithTax),
        emphasis: true,
    });
    return rows;
}
